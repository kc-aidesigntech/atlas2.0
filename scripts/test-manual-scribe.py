"""Exercise the shipped Scribe editor and recorder offline with synthetic sessions and audio."""
import json
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def build(directory):
    client = directory / "client.js"
    client.write_text("""
export const supabaseProject = {url:'https://fixture.invalid',publishableKey:'sb_publishable_fixture'}
export const hasSupabaseConfig = true
export const supabase = {auth:{getSession:async()=>({data:{session:window.session}})},schema:()=>({from:()=>({
  select:()=>({order:async()=>({data:window.rows})}),
  insert:payload=>({select:()=>({single:async()=>{
    const data={...payload,id:'fixture-1'};window.rows=[data];return {data}
  }})})
})})}
""")
    auth = directory / "auth.js"
    auth.write_text("export const useSupabaseAuth = () => ({session:window.session})")
    warmline = directory / "warmline.js"
    warmline.write_text("export default () => null")
    script = directory / "scribe.js"
    subprocess.run([ROOT / "node_modules/.bin/esbuild", "--bundle", "--loader=jsx", "--jsx=automatic",
                    f"--alias:@/lib/supabaseClient={client}", f"--alias:@/auth/SupabaseAuthProvider={auth}",
                    f"--alias:@/features/atlas2026/singlepane/components/PrayPhoneListenButton={warmline}",
                    f"--alias:@/features/atlas2026/components/AtlasArrowIcon={warmline}",
                    '--define:process.env.NODE_ENV="production"',
                    "--define:import.meta.env.VITE_ATLAS_PROCESSOR_OPERATIONS=window.operations",
                    f"--outfile={script}"], check=True, cwd=ROOT, text=True, input="""
import {createRoot} from 'react-dom/client'
import Scribe from './src/features/atlas2026/scribe/StandaloneScribePage'
window.session={access_token:'fixture.session.token',user:{id:'fixture-user'}}
window.calls=[];window.rows=[];window.mic=0;window.stopped=0
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{
  window.mic++;return {getTracks:()=>[{stop(){window.stopped++}}]}
}}})
window.MediaRecorder=class{
  static isTypeSupported(){return true}
  mimeType='audio/webm';state='inactive'
  start(){this.state='recording'}
  stop(){this.state='inactive';this.ondataavailable({data:new Blob(['fixture audio'])});this.onstop()}
}
window.fetch=async(url, init={})=>{
  window.calls.push({url,method:init.method??'GET',body:init.body??'',redirect:init.redirect})
  if(!url.startsWith('https://fixture.invalid/functions/v1/atlas-processor/'))throw Error('Unexpected request')
  if(window.mode==='missing')return new Response(null,{status:404})
  if(window.mode==='denied')return new Response(null,{status:403})
  const operation=url.split('/').pop()
  return Response.json(init.method!=='POST' ? {available:true,operation} : operation==='transcribe'
    ? {text:'synthetic transcript'} : {subjective:'synthetic generated draft',model:'fixture'})
}
createRoot(document.getElementById('root')).render(<Scribe/>)
""")
    return script


def verify(script):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=[
            "--disable-background-networking", "--disable-component-update", "--host-resolver-rules=MAP * ~NOTFOUND"])
        for mode in ["off", "missing", "denied", "approved", "revoked", "switched"]:
            ctx = browser.new_context(offline=True, service_workers="block")
            page = ctx.new_page()
            page.set_default_timeout(5000)
            errors, network = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("request", lambda r: network.append(r.url))
            page.set_content('<main id="root"></main>')
            page.evaluate("opts => Object.assign(window,opts)", {
                "mode": mode, "operations": "" if mode == "off" else "transcribe,generate-soap-note"})
            page.add_script_tag(path=script)
            manual = page.get_by_role("button", name="write a manual note")
            record = page.get_by_role("button", name="start recording")
            expect(manual).to_be_visible()
            if mode in ["off", "missing", "denied"]:
                expect(record).to_have_count(0)
                manual.click()
                expect(page.get_by_role("button", name="send transcript to generate note")).to_have_count(0)
                page.get_by_role("textbox", name="conversation transcript").fill("synthetic typed transcript")
                page.get_by_role("textbox", name="Subjective", exact=True).fill("synthetic manual note")
                assert page.evaluate("rows.length") == 0
                page.get_by_role("button", name="save draft").click()
                expect(page.get_by_text("Encounter draft saved.")).to_be_visible()
                assert page.evaluate("rows[0].transcript_text") == "synthetic typed transcript"
                page.get_by_role("button", name="close", exact=True).click()
                page.get_by_role("button", name="open", exact=True).click()
                expect(page.get_by_role("textbox", name="Subjective", exact=True)).to_have_value("synthetic manual note")
                assert page.evaluate("mic") == 0
                calls = page.evaluate("calls")
                assert len(calls) == (0 if mode == "off" else 2), calls
                assert all(c["method"] == "GET" and not c["body"] for c in calls)
            else:
                record.click()
                stop = page.get_by_role("button", name="stop and generate note")
                expect(stop).to_be_visible()
                assert page.evaluate("mic") == 1
                if mode == "revoked":
                    page.evaluate("window.mode='denied'")
                if mode == "switched":
                    page.evaluate("window.session={access_token:'other.session.token',user:{id:'other-user'}}")
                stop.click()
                transcript = page.get_by_role("textbox", name="conversation transcript")
                expect(transcript).to_be_visible()
                posts = [c for c in page.evaluate("calls") if c["method"] == "POST"]
                if mode in ["revoked", "switched"]:
                    assert not posts
                    expect(transcript).to_have_value("")
                else:
                    expect(transcript).to_have_value("synthetic transcript")
                    expect(page.get_by_role("textbox", name="Subjective", exact=True)).to_have_value("synthetic generated draft")
                    assert len(posts) == 2 and json.loads(posts[1]["body"])["transcript"] == "synthetic transcript"
                assert page.evaluate("stopped") == 1
            assert not network and not errors, (network, errors)
            ctx.close()
        browser.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        verify(build(Path(work)))
    print("Scribe: manual/off, missing, denied, approved recording, revoked access and switched account passed offline.")
