"""The page icon: a tin roof. python3 tools/favicon.py      needs pillow"""
import os
from PIL import Image, ImageDraw
im = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
g.polygon([(16, 120), (128, 40), (240, 120)], fill=(178, 66, 52)); g.rectangle([48, 120, 208, 224], fill=(190, 192, 188))
for x in range(64, 208, 24): g.line([(x, 120), (x, 224)], fill=(150, 154, 150), width=6)
im.resize((64, 64), Image.LANCZOS).save(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src/resources/images/favicon.png'))
