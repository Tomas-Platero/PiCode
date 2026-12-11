"""Builds the README screenshots: crops the raw captures and frames them.

Usage: python frame.py <captures-dir>
The captures are full-window PNGs of PiCode at 3840x2160, showing demo data only:
agent.png, editor.png, review.png, providers.png and themes.png.
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))

# (output, capture, crop box or None, width of the framed image)
SETTINGS_WINDOW = (388, 257, 3452, 1901)
SHOTS = [
	('layout-agent.png', 'agent.png', None, 2000),
	('layout-editor.png', 'editor.png', None, 2000),
	('chat.png', 'review.png', (684, 154, 3018, 2139), 1700),
	('chat-settings.png', 'providers.png', SETTINGS_WINDOW, 1800),
	('settings.png', 'themes.png', SETTINGS_WINDOW, 1800),
]

# Colour blobs of the backdrop: (x, y, radius, colour), relative to its width.
BLOBS = [
	(.05, .0, .6, (37, 99, 235)),
	(.95, .1, .55, (124, 58, 237)),
	(.9, 1, .6, (14, 165, 233)),
	(.2, 1.05, .5, (79, 70, 229)),
]


def rounded_mask(size, radius):
	mask = Image.new('L', (size[0] * 2, size[1] * 2), 0)
	ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] * 2 - 1, size[1] * 2 - 1), radius * 2, fill=255)
	return mask.resize(size, Image.LANCZOS)


def backdrop(w, h):
	# Painted small and scaled up, so the blobs melt into each other.
	size = sw, sh = 160, max(2, 160 * h // w)
	out = Image.new('RGB', size, (14, 20, 48))
	for x, y, r, colour in BLOBS:
		radius = r * sw * .75
		mask = Image.new('L', size, 0)
		ImageDraw.Draw(mask).ellipse((x * sw - radius, y * sh - radius, x * sw + radius, y * sh + radius), fill=205)
		out = Image.composite(Image.new('RGB', size, colour), out, mask.filter(ImageFilter.GaussianBlur(sw * .14)))
	return out.resize((w, h), Image.BICUBIC)


def frame(shot, width, pad=56, radius=16):
	inner = width - 2 * pad
	shot = shot.resize((inner, round(shot.height * inner / shot.width)), Image.LANCZOS)
	size = w, h = width, shot.height + 2 * pad
	canvas = backdrop(w, h)
	# Drop shadow.
	shadow = Image.new('L', size, 0)
	ImageDraw.Draw(shadow).rounded_rectangle((pad, pad + 16, w - pad, h - pad + 16), radius, fill=165)
	canvas = Image.composite(Image.new('RGB', size, (4, 6, 20)), canvas, shadow.filter(ImageFilter.GaussianBlur(24)))
	# The window itself, with a thin border.
	border = Image.new('RGB', (shot.width + 2, shot.height + 2), (86, 98, 140))
	canvas.paste(border, (pad - 1, pad - 1), rounded_mask(border.size, radius + 1))
	canvas.paste(shot, (pad, pad), rounded_mask(shot.size, radius))
	canvas = canvas.convert('RGBA')
	canvas.putalpha(rounded_mask(size, 28))
	return canvas


def status_columns(agent):
	"""The Status column of the Agent layout, split in two so it reads wide instead of tall."""
	left, right = agent.crop((3034, 169, 3817, 1044)), agent.crop((3034, 1044, 3817, 1759))
	out = Image.new('RGB', (left.width + right.width + 20, left.height + 30), left.getpixel((left.width - 20, left.height - 6)))
	out.paste(left, (0, 10))
	out.paste(right, (left.width + 20, 20))
	return out


def main(captures):
	def load(name):
		return Image.open(os.path.join(captures, name)).convert('RGB')

	for name, src, box, width in SHOTS:
		img = load(src)
		frame(img.crop(box) if box else img, width).save(os.path.join(HERE, name), optimize=True)
	frame(status_columns(load('agent.png')), 1200, pad=44).save(os.path.join(HERE, 'status.png'), optimize=True)


if __name__ == '__main__':
	main(sys.argv[1])
