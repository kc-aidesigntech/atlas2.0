#!/usr/bin/env python3
"""Verify the manual public form, failure handling and account boundaries with a synthetic browser."""
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = """
import { build } from 'esbuild';
const result=await build({entryPoints:['verification/privacy_referral_browser.jsx'],bundle:true,write:false,
  loader:{'.png':'dataurl','.svg':'dataurl'}, define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
  plugins:[{name:'synthetic-database',setup(b){
    b.onResolve({filter:/^@\\/lib\\/supabaseClient$/},()=>({path:'db',namespace:'synthetic'}));
    b.onLoad({filter:/.*/,namespace:'synthetic'},()=>({contents:'export const supabase=window.fixture.db, hasSupabaseConfig=true'}))
  }}]});
process.stdout.write(result.outputFiles[0].text)
"""
INIT = """
(() => {
  const legacy = 'atlas2026.public.referral-queue.v1'
  const first = {id:'pickup-referral-first', fullName:'Synthetic local only', status:'available', zCodeTags:[]}
  const original = JSON.stringify([first, {...first,id:'pickup-referral-second'}])
  localStorage.setItem(legacy,original)
  localStorage.setItem('atlas2026.singlepane.regulation-tests.v1', JSON.stringify([first]))
  sessionStorage.setItem('atlas.remembered.synthetic.workspace', JSON.stringify(first))
  sessionStorage.setItem('atlas2026.singlepane.session.remote-session', JSON.stringify(first))
  localStorage.setItem('unrelated-preference','keep')
  const calls = [], writes = [], rows = new Map(), listeners = new Set()
  const setItem = Storage.prototype.setItem
  Storage.prototype.setItem = function(k,v) { writes.push([k,v]); return setItem.call(this,k,v) }
  let session = null
  const change = id => {
    session = id ? {user:{id,email:id+'@example.invalid',user_metadata:{full_name:'Synthetic staff'}}} : null
    for (const listener of listeners) listener(id ? 'SIGNED_IN':'SIGNED_OUT',session)
  }
  const failed = {data:null,error:{code:'42501',message:'synthetic denial'}}
  const query = new Proxy({}, {get(_,k){ return k==='then' ? (resolve)=>resolve(failed) : ()=>query }})
  const db = {
    auth: {onAuthStateChange(cb){listeners.add(cb);queueMicrotask(()=>cb('INITIAL_SESSION',session));
      return {data:{subscription:{unsubscribe(){listeners.delete(cb)}}}}},getSession:async()=>({data:{session}}),
      signOut:async()=>{change(null);return {error:null}}},
    schema(){return {from(){return query},async rpc(name,args){
      calls.push({name,args})
      if(name==='fn_submit_public_referral') {
        rows.set(args.p_record.id,args.p_record)
        if(fixture.lostReply){fixture.lostReply=false;return failed}
        return {data:true,error:null}
      }
      if(name==='fn_is_system_admin') return {data:session?.user.id==='coordinator'}
      if(name==='fn_confirm_legacy_referral') {
        if(fixture.interrupt){fixture.interrupt=false;change('other')}
        return {data:fixture.confirmed.includes(args.p_record_id)}
      }
      return failed
    }}}
  }
  window.fixture={calls,writes,rows,db,change,legacy,original,confirmed:[],lostReply:true}
})()
"""


def main():
    bundle = subprocess.run(["node", "--input-type=module", "-e", BUILD], cwd=ROOT, capture_output=True, check=True).stdout
    with sync_playwright() as pw:
        executable = os.getenv("CHROME_EXECUTABLE") or next((str(p) for p in [
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path(pw.chromium.executable_path)] if p.exists()), None)
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        try:
            page = browser.new_page()
            unexpected = []
            def serve(route):
                if route.request.url == "https://fixture.invalid/":
                    route.fulfill(content_type="text/html", body='<div id="root"></div><script src="/test.js"></script>')
                elif route.request.url == "https://fixture.invalid/test.js":
                    route.fulfill(content_type="application/javascript", body=bundle)
                else:
                    unexpected.append(route.request.url)
                    route.abort()
            page.route("**/*", serve)
            page.add_init_script(INIT)
            page.goto("https://fixture.invalid/")
            form = page.locator("form")
            form.wait_for()
            f = page.evaluate
            assert f("fixture.calls.length") == 0
            assert page.get_by_text("Synthetic local only").count() == 0
            assert page.get_by_text("recent referrals", exact=True).count() == 0
            assert f("localStorage.getItem(fixture.legacy) === fixture.original && !sessionStorage.length")
            assert f("localStorage.getItem('unrelated-preference') === 'keep'")
            form.get_by_placeholder("name of person entering").fill("Synthetic Referrer")
            form.get_by_placeholder("participant full name").fill("Synthetic Subject")
            form.locator("textarea").fill("Synthetic private situation")
            form.get_by_placeholder("name@example.com", exact=True).fill("subject@example.invalid")
            form.get_by_role("button", name="existing partner", exact=True).click()
            form.get_by_placeholder("organization name", exact=True).fill("Synthetic Clinic")
            submit = form.get_by_role("button", name="submit referral", exact=True)
            submit.click()
            form.get_by_text("Submission was not confirmed.", exact=False).wait_for()
            assert form.get_by_placeholder("participant full name").input_value() == "Synthetic Subject"
            submit.click()
            form.get_by_text("referral submitted to navigator queue.").wait_for()
            assert f("fixture.rows.size===1 && fixture.calls.length===2 && JSON.stringify(fixture.calls[0])===JSON.stringify(fixture.calls[1])")
            assert not f("fixture.writes.length")
            print("PASS real public form: no history, manual existing partner, lost response, identical retry, no disk writes")

            f("fixture.change('first')")
            page.locator('[data-account="first"]').wait_for()
            form.get_by_placeholder("participant full name").fill("Unsaved first account")
            f("""() => {window.oldOwner=fixture.captureWorkspaceSession();fixture.writeRemembered(oldOwner,'workspace:test','synthetic history')}""")
            assert f("fixture.readRemembered(oldOwner,'workspace:test') === 'synthetic history'")
            f("fixture.change('other')")
            page.locator('[data-account="other"]').wait_for()
            assert form.get_by_placeholder("participant full name").input_value() == ""
            assert f("""() => {fixture.writeRemembered(oldOwner,'workspace:late','late');
                return !oldOwner.memory.size && !fixture.readRemembered(fixture.captureWorkspaceSession(),'workspace:test')}""")
            f("fixture.change('first')")
            page.locator('[data-account="first"]').wait_for()
            assert f("!fixture.readRemembered(oldOwner,'workspace:late') && !fixture.readRemembered(fixture.captureWorkspaceSession(),'workspace:test')")
            page.get_by_role("button", name="sign out", exact=True).click()
            page.locator('[data-account="anonymous"]').wait_for()
            assert f("localStorage.getItem(fixture.legacy) === fixture.original")
            print("PASS sign-out, same-role account switch, late write and same-account reentry isolation")

            f("fixture.change('coordinator')")
            page.locator('[data-account="coordinator"]').wait_for()
            assert f("""async () => {
              const s={defaultCadence:'weekly',enrolleeSettings:{},isActiveForNewEnrollees:true}
              const r=await Promise.allSettled([fixture.loadPublicReferralQueueRecords(),fixture.loadRegulationTestHistory('synthetic','ipf'),
                fixture.saveRegulationTestSubmission({testType:'mh_sca',answers:[],enrolleeId:'synthetic',enrolleeName:'Synthetic Subject'}),
                fixture.loadAdminPortalRegistry(),fixture.saveAdminPortalRegistry({}),fixture.loadRegulationReviewSettings(),
                fixture.saveRegulationReviewSettings(s),fixture.loadAccountSettings(),fixture.saveAccountSettings({})])
              return r.every(x=>x.status==='rejected') && fixture.writes.length===0
            }""")
            f("fixture.confirmed=['pickup-referral-first']")
            assert f("fixture.confirmLegacyDeviceReferrals()") == "retained"
            assert f("localStorage.getItem(fixture.legacy) === fixture.original")
            f("fixture.confirmed.push('pickup-referral-second'); fixture.interrupt=true")
            assert f("fixture.confirmLegacyDeviceReferrals()") == "retained"
            assert f("localStorage.getItem(fixture.legacy) === fixture.original")
            f("fixture.change('coordinator')")
            assert f("fixture.confirmLegacyDeviceReferrals()") == "removed"
            assert f("localStorage.getItem(fixture.legacy)") is None
            assert f("""fixture.calls.filter(c=>c.name==='fn_confirm_legacy_referral').every(c=>
              Object.keys(c.args).length===2 && /^[a-f0-9]{64}$/.test(c.args.p_digest) && !JSON.stringify(c.args).includes('Synthetic'))""")
            assert not unexpected, json.dumps(unexpected)
            print("PASS failed clinical reads/writes; partial, interrupted and fully acknowledged device reconciliation")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
