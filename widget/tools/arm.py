import numpy as np;from PIL import Image
for n in ('12','10','7'):
    a=np.asarray(Image.open(f'dk/arm-{n}-000000.png').convert('RGB')).astype(np.int32);b=np.asarray(Image.open(f'dk/arm-{n}-ffffff.png').convert('RGB')).astype(np.int32)
    top=int(b.max());al=np.clip(255-(b-a).max(2)*255//top,0,255);al[al<8]=0
    rgb=np.clip(a*255//np.maximum(al,1)[...,None],0,255)
    Image.fromarray(np.dstack([rgb,al]).astype(np.uint8),'RGBA').save(f'dk/arm-{n}.png')
d=Image.open('dk/deck.jpg').convert('RGBA');W=600
o=Image.new('RGB',(1800,600))
for i,(id,k,n) in enumerate([('bew',1,'12'),('spb',.83,'10'),('imm',.58,'7')]):
    c=d.copy();r=int(W*.3565*k);q=Image.open(f'dk/disc-{id}.jpg').resize((2*r,2*r));m=Image.new('L',(8*r,8*r));from PIL import ImageDraw;ImageDraw.Draw(m).ellipse((4,4,8*r-4,8*r-4),fill=255);m=m.resize((2*r,2*r))
    c.paste(q,(int(W*(.5-3/43*1.01))-r,int(W*(.5-4.5/43*1.01))-r),m);c.alpha_composite(Image.open(f'dk/arm-{n}.png'));o.paste(c.convert('RGB'),(i*600,0))
o.save('/tmp/c.jpg')
