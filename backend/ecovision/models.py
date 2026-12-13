"""Trend modelling: a holdout backtest plus a clearly separated forecast.

The original code fit a model on every year and returned those same fitted
values as "predictions", with R2 measured on the rows it had just learned.
Here the last years are held out, metrics come from that held-out window, and
future years are a separate series the UI can label as an extrapolation.
"""
from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.svm import SVR
from sklearn.tree import DecisionTreeRegressor

from .data import get_dataset

MODEL_REGISTRY: dict[str, dict[str, Any]] = {
    "linear_regression": {
        "key": "linear_regression",
        "label": "Linear regression",
        "family": "Parametric",
        "extrapolates": True,
    },
    "polynomial_reg": {
        "key": "polynomial_reg",
        "label": "Polynomial regression (degree 3)",
        "family": "Parametric",
        "extrapolates": True,
    },
    "decision_tree": {
        "key": "decision_tree",
        "label": "Decision tree",
        "family": "Tree",
        "extrapolates": False,
    },
    "random_forest": {
        "key": "random_forest",
        "label": "Random forest (200 trees)",
        "family": "Ensemble",
        "extrapolates": False,
    },
    "svm": {
        "key": "svm",
        "label": "Support vector regression (RBF)",
        "family": "Kernel",
        "extrapolates": False,
    },
}

MIN_OBSERVATIONS = 8
MAX_HORIZON = 20
DEFAULT_HORIZON = 5

BASE_CAVEAT = (
    "Model output fitted to the bundled dataset. It is a statistical extrapolation "
    "of the historical series, not a forecast of policy, prices or events."
)


class ModelError(ValueError):
    pass


def available_models() -> list[dict[str, Any]]:
    return list(MODEL_REGISTRY.values())


def _build(algorithm: str):
    if algorithm == "linear_regression":
        return LinearRegression()
    if algorithm == "polynomial_reg":
        return Pipeline(
            [
                ("poly", PolynomialFeatures(degree=3, include_bias=False)),
                ("regressor", LinearRegression()),
            ]
        )
    if algorithm == "decision_tree":
        return DecisionTreeRegressor(random_state=0)
    if algorithm == "random_forest":
        return RandomForestRegressor(n_estimators=200, random_state=0, n_jobs=1)
    if algorithm == "svm":
        return Pipeline(
            [
                ("scale", StandardScaler()),
                ("regressor", SVR(C=1.0, gamma="scale", epsilon=0.1)),
            ]
        )
    raise ModelError(f"Unknown algorithm '{algorithm}'")


def _metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float | None]:
    if y_true.size == 0:
        return {"r2": None, "mae": None, "rmse": None, "mape": None, "n": 0}
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred)) if y_true.size >= 2 else None
    nonzero = np.abs(y_true) > 1e-9
    mape = float(np.mean(np.abs((y_true[nonzero] - y_pred[nonzero]) / y_true[nonzero])) * 100) if nonzero.any() else None
    return {"r2": r2, "mae": mae, "rmse": rmse, "mape": mape, "n": int(y_true.size)}


def analyze(
    country: str,
    indicator: str,
    algorithm: str,
    horizon: int = DEFAULT_HORIZON,
    holdout: int | None = None,
) -> dict[str, Any]:
    if algorithm not in MODEL_REGISTRY:
        raise ModelError(f"Unknown algorithm '{algorithm}'")
    horizon = max(1, min(int(horizon or DEFAULT_HORIZON), MAX_HORIZON))

    dataset = get_dataset()
    frame = dataset.country_frame(country)
    if frame is None:
        raise ModelError(f"No dataset rows for country '{country}'")
    frame = frame.dropna(subset=[indicator])
    years = frame["year"].to_numpy(dtype=float)
    values = frame[indicator].to_numpy(dtype=float)
    n = years.size
    if n < MIN_OBSERVATIONS:
        raise ModelError(
            f"{indicator} has only {n} observed years for {country}; at least {MIN_OBSERVATIONS} are needed to hold out a test window."
        )

    if holdout is None:
        holdout = max(3, int(round(n * 0.2)))
    holdout = max(2, min(int(holdout), n - 5))
    split = n - holdout

    X, y = years.reshape(-1, 1), values
    model = _build(algorithm)
    model.fit(X[:split], y[:split])
    test_pred = model.predict(X[split:])
    test_metrics = _metrics(y[split:], test_pred)

    full_model = _build(algorithm)
    full_model.fit(X, y)
    fitted = full_model.predict(X)

    future_years = years[-1] + np.arange(1, horizon + 1)
    future_X = future_years.reshape(-1, 1)
    forecast = full_model.predict(future_X)

    caveats: list[str] = [BASE_CAVEAT]
    interval_method = "residual"

    if algorithm == "random_forest" and hasattr(full_model, "estimators_"):
        tree_preds = np.vstack([tree.predict(future_X) for tree in full_model.estimators_])
        lower = np.percentile(tree_preds, 10, axis=0)
        upper = np.percentile(tree_preds, 90, axis=0)
        interval_method = "ensemble spread: 10th-90th percentile of 200 tree predictions"
        caveats.append(
            "Random forest predictions are flat outside the observed years: tree ensembles cannot extrapolate a trend. "
            "The forecast is a level estimate, not a trajectory."
        )
    elif algorithm in ("decision_tree", "svm"):
        rmse = test_metrics["rmse"] or 0.0
        lower = forecast - 1.96 * rmse
        upper = forecast + 1.96 * rmse
        interval_method = "holdout RMSE: prediction +/- 1.96 x RMSE on the held-out years"
        caveats.append(
            f"{MODEL_REGISTRY[algorithm]['label']} cannot extrapolate a trend beyond the observed years: "
            "future values are effectively a flat level. Read the forecast as a level estimate only."
        )
    else:
        rmse = test_metrics["rmse"] or 0.0
        lower = forecast - 1.96 * rmse
        upper = forecast + 1.96 * rmse
        interval_method = "holdout RMSE: prediction +/- 1.96 x RMSE on the held-out years"

    if holdout < 3:
        caveats.append(f"Only {holdout} year(s) were held out, so the test metrics are unstable.")
    if test_metrics["r2"] is not None and test_metrics["r2"] < 0:
        caveats.append("The held-out R2 is negative: the model performs worse than predicting the mean on unseen years.")

    return {
        "country": dataset.resolve_country(country),
        "indicator": indicator,
        "algorithm": algorithm,
        "algorithm_label": MODEL_REGISTRY[algorithm]["label"],
        "extrapolates": MODEL_REGISTRY[algorithm]["extrapolates"],
        "observed": {
            "years": years.astype(int).tolist(),
            "values": [float(v) for v in values],
        },
        "fitted": {
            "years": years.astype(int).tolist(),
            "values": [float(v) for v in fitted],
        },
        "forecast": {
            "years": future_years.astype(int).tolist(),
            "values": [float(v) for v in forecast],
            "lower": [float(v) for v in lower],
            "upper": [float(v) for v in upper],
            "interval_method": interval_method,
        },
        "metrics": {
            "train": _metrics(y[:split], fitted[:split]),
            "test": test_metrics,
            "n_observations": int(n),
            "n_train": int(split),
            "n_test": int(holdout),
            "test_years": years[split:].astype(int).tolist(),
        },
        "caveats": caveats,
    }
