"""Build the non-playable relief ring from Copernicus GLO-30 N37 E126.
Usage: python tools/crop_dem.py /path/to/Copernicus_DSM_COG_10_N37_00_E126_00_DEM.tif
Requires Pillow and NumPy. PixelIsPoint WGS84 samples, EGM2008 metres.
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

image = Image.open(sys.argv[1])
dx, dy, _ = image.tag_v2[33550]
_, _, _, west, north, _ = image.tag_v2[33922]
assert (west, north) == (126, 38) and image.size == (3600, 3600)
lat, lon = 37.151573, 126.742989
# Tangent-plane radii at the runway. Limit approximation to a few km.
angle = np.deg2rad(lat)
k = 1 - 0.00669438 * np.sin(angle)**2
east = np.pi/180 * 6378137 * np.cos(angle) / np.sqrt(k)
south = np.pi/180 * 6378137 * (1 - 0.00669438) / k**1.5
z, x = np.mgrid[-4800:4801:30, -4800:4801:30]
i = (lon + x/east - west) / dx
j = (north - lat + z/south) / dy
u, v = np.floor(i).astype(int), np.floor(j).astype(int)
a, b = i-u, j-v
data = np.asarray(image)
grid = (1-b)*((1-a)*data[v,u]+a*data[v,u+1]) + b*((1-a)*data[v+1,u]+a*data[v+1,u+1])
assert np.all(np.isfinite(grid)) and grid.min() > -100 and grid.max() < 1000
print('Reference centre and min/max AMSL',grid[160,160],grid.min(),grid.max())
target = Path('assets/terrain/sagot-glo30.bin')
target.parent.mkdir(parents=True,exist_ok=True)
np.rint(grid*10).astype('<i2').tofile(target)
