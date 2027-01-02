import sys,json,math
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageStat,ImageChops
labels=sys.argv[1:]
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',21)
def sheet(labels):
    w,h=Image.open(f'{labels[0]}-a.png').size
    canvas=Image.new('RGB',(w*2+8,len(labels)*(h+46)),'#11202b')
    draw=ImageDraw.Draw(canvas)
    for i,label in enumerate(labels):
        a,b=[Image.open(f'{label}-{v}.png').convert('RGB') for v in ['a','b']]
        diff=ImageChops.difference(a,b)
        print(label,diff.getbbox(),[round(d,3) for d in ImageStat.Stat(diff).mean])
        for j,(pic,title) in enumerate(((a,'A   ORIGINAL'),(b,'B   TURQUOISE SHALLOWS'))):
            x,y=j*(w+8),i*(h+46)
            canvas.paste(pic,(x,y+46))
            draw.text((x+16,y+11),title,font=font,fill='#fafafa')
    canvas.save("relax-sea-ab.jpg",quality=95,subsampling=0)
    canvas.thumbnail((950,1300))
    canvas.save('thumb.jpg',quality=94)
sheet(labels)
