# Gera a marca do Baú. O "ú" é uma caixa aberta e o acento é a tampa.
import math
def tampa(cx,cy,l,h,ang,r):
    a=math.radians(ang);c,s=math.cos(a),math.sin(a);P=lambda x,y:(round(cx+x*c-y*s,2),round(cy+x*s+y*c,2));w,k=l/2,h/2
    q=[((-w+r,-k),(w-r,-k)),((w,-k+r),(w,k-r)),((w-r,k),(-w+r,k)),((-w,k-r),(-w,-k+r))];d=''
    for i,(p1,p2) in enumerate(q): a1,a2=P(*p1),P(*p2); d+=('M' if i==0 else f'A{r} {r} 0 0 1 ')+f'{a1[0]} {a1[1]}L{a2[0]} {a2[1]}'
    f=P(-w+r,-k); return d+f'A{r} {r} 0 0 1 {f[0]} {f[1]}Z'
CAIXA='M40 100H84V168A12 12 0 0 0 96 180H160A12 12 0 0 0 172 168V100H216V184A40 40 0 0 1 176 224H80A40 40 0 0 1 40 184Z'
TAMPA=tampa(139,56,158,44,-15,9)
ROXO,OURO='#7823B1','#FFB524'
svg=lambda c,vb='0 0 256 256',t='Baú':f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>{t}</title>{c}</svg>\n'
p=lambda d,f,x='':f'<path fill="{f}" {x}d="{d}"/>'
w=lambda n,s:open(n,'w').write(s)
def simbolo(a,b): return p(CAIXA,a)+p(TAMPA,b)
w('a-simbolo.svg',svg(simbolo('#000','#000')))
# palavra: b, a e ú com a mesma parede de 44 e a mesma altura de caixa
B='M0 20H44V100H136A40 40 0 0 1 176 140V184A40 40 0 0 1 136 224H40A40 40 0 0 1 0 184ZM44 144V180H124A8 8 0 0 0 132 172V152A8 8 0 0 0 124 144Z'
A='M40 100H176V224H40A40 40 0 0 1 0 184V140A40 40 0 0 1 40 100ZM52 144A8 8 0 0 0 44 152V172A8 8 0 0 0 52 180H132V144Z'
def palavra(a,b): return p(B,a,'fill-rule="evenodd" ')+p(A,a,'fill-rule="evenodd" transform="translate(200 0)" ')+f'<g transform="translate(360 0)">{simbolo(a,b)}</g>'
w('a-palavra.svg',svg(palavra('#000','#000'),'0 0 580 256'))
# alternativas não usadas
w('alternativa-gavetas.svg',svg(p('M44 28H164A52 52 0 0 1 190 124A54 54 0 0 1 172 228H44ZM88 68V84H140V68ZM88 164V180H148V164Z','#000','fill-rule="evenodd" '),t='Alternativa: duas gavetas que formam o B'))
w('alternativa-aviao.svg',svg(p('M28 116L228 32L188 132H140L120 160L100 132H60ZM36 156H88L108 184H132L152 156H220V188A36 36 0 0 1 184 224H72A36 36 0 0 1 36 188Z','#000'),t='Alternativa: o avião pousa na caixa'))
# finais
w('simbolo.svg',svg(simbolo(ROXO,OURO)));w('simbolo-claro.svg',svg(simbolo('#fff',OURO)));w('simbolo-preto.svg',svg(simbolo('#000','#000')));w('simbolo-branco.svg',svg(simbolo('#fff','#fff')))
w('palavra.svg',svg(palavra('#0B0614',OURO),'0 0 580 256'));w('palavra-clara.svg',svg(palavra('#fff',OURO),'0 0 580 256'))
w('icone.svg',svg(f'<rect width="256" height="256" rx="58" fill="{ROXO}"/><g transform="translate(128 130) scale(.66) translate(-128 -128)">{simbolo("#fff",OURO)}</g>'))
w('icone-cheio.svg',svg(f'<rect width="256" height="256" fill="{ROXO}"/><g transform="translate(128 130) scale(.56) translate(-128 -128)">{simbolo("#fff",OURO)}</g>'))
print(TAMPA)
