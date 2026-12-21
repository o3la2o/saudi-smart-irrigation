from pathlib import Path
root=Path(__file__).parent.parent
html=(root/'presentation.html').read_text(encoding='utf-8')
css=(root/'presentation.css').read_text(encoding='utf-8')
core=(root/'sim-core.js').read_text(encoding='utf-8')
ui=(root/'presentation.js').read_text(encoding='utf-8')
html=html.replace('<link rel="stylesheet" href="presentation.css">','<style>\n'+css+'\n</style>')
for name in ['sim-core.js','presentation.js']:
    html=html.replace(f'<script src="{name}" defer></script>','')
scripts='\n<script>\n'+core.replace('</script','<\\/script')+'\n</script>\n<script>\n'+ui.replace('</script','<\\/script')+'\n</script>\n'
html=html.replace('</body>',scripts+'</body>')
out=root/'output/Saudi_Irrigation_Live.html'
out.write_text(html,encoding='utf-8')
print(f'Self-contained offline presentation: {out} ({out.stat().st_size:,} bytes)')
