import os,sys,urllib.parse
from playwright.sync_api import sync_playwright
url=sys.argv[1]; script=open(sys.argv[2]).read()
p=urllib.parse.urlparse(os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy'))
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',proxy={'server':f'{p.scheme}://{p.hostname}:{p.port}','username':p.username or '','password':p.password or ''},args=['--ignore-certificate-errors'])
    ctx=b.new_context(user_agent="Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36",ignore_https_errors=True)
    pg=ctx.new_page()
    pg.add_init_script("window.__out=null;window.flutter_inappwebview={callHandler:(n,v)=>{window.__out=v}};")
    pg.goto(url,wait_until='load',timeout=60000)
    pg.evaluate(script)
    pg.wait_for_function("window.__out!==null",timeout=40000)
    out=pg.evaluate("window.__out")
    import sys as _s
    if '--raw' in _s.argv: _s.stdout.write(out)
    else: print(len(out)); print(out[:1500])
    b.close()
