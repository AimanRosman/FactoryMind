import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
(async()=>{
 const browser=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath()), args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const url=process.env.PREVIEW_URL||'http://127.0.0.1:3000/';
 await page.goto(url,{waitUntil:'networkidle'});
 await page.locator('[data-models-ready="true"]').waitFor();
 await page.evaluate(()=>{
  const gl=document.querySelector('canvas').getContext('webgl2');
  window.testContext=gl.getExtension('WEBGL_lose_context');
  if(!window.testContext)throw Error('Context-loss extension unavailable');
  window.testContext.loseContext();
 });
 await page.getByText('3D rendering paused',{exact:true}).waitFor();
 await page.evaluate(()=>window.testContext.restoreContext());
 await page.locator('[data-models-ready="true"]').waitFor();
 assert.equal(await page.locator('.scene-context-recovery').count(),0);
 console.log('Graphics context loss and restoration passed');
 const fail=await browser.newPage({viewport:{width:1440,height:1000}});
 await fail.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  window.blockTestGraphics=true;
  HTMLCanvasElement.prototype.getContext=function(type,...args){
   if(type==='webgl2'&&window.blockTestGraphics)return null;
   return original.call(this,type,...args);
  };
 });
 await fail.goto(url,{waitUntil:'networkidle'});
 await fail.getByRole('button',{name:'Retry in compatibility mode',exact:true}).waitFor();
 await fail.getByText('Technical details',{exact:true}).click();
 assert.match(await fail.locator('.scene-recovery pre').innerText(),/WebGL context/i);
 await fail.getByRole('button',{name:'Pause line',exact:true}).click();
 await fail.getByRole('button',{name:'Resume line',exact:true}).waitFor();
 await fail.evaluate(()=>{window.blockTestGraphics=false});
 await fail.getByRole('button',{name:'Retry in compatibility mode',exact:true}).click();
 await fail.locator('[data-models-ready="true"]').waitFor();
 await fail.getByRole('button',{name:'Resume line',exact:true}).waitFor();
 const graphics=await fail.locator('canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2');return {antialias:gl.getContextAttributes().antialias,ratio:devicePixelRatio,width:canvas.width,css:canvas.clientWidth}});
 assert.equal(graphics.antialias,false);
 assert.equal(graphics.width,graphics.css);
 console.log('Renderer failure details, compatibility retry and retained simulation state passed');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
