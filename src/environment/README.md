# Environment

See [architecture](../../ARCHITECTURE.md) and [terrain source](../../docs/airfields/Sagot-ri-terrain-elevation.md). DynamicEnvironment receives Korean wall time encoded in UTC fields. It produces approximate sunlight, meteorological wind direction and gusts. Landscape adds sky, clouds, environmental lighting, surfaces and distant relief. Clear, cloudy and mist are visual presets. No live weather service is used.
