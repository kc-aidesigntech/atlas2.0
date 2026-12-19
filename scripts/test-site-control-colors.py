"""Check rendered Atlas control colors offline after running npm run build."""
import os
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
WHITE = "rgb(255, 255, 255)"
BLACK = "rgb(0, 0, 0)"

COMPONENTS = """
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AtlasTextButton, AtlasCloseButton, AtlasTextLink, AtlasStatusPill } from '@/features/atlas2026/components/AtlasPrimitives'
import ZCodeBadge from '@/features/atlas2026/components/ZCodeBadge'
import Sidebar from '@/features/atlas2026/admin/components/AdminControlPanelSidebar'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectTrigger } from '@/components/ui/select'
import { SP_COLORS, TIER_BADGE_COLORS } from '@/features/atlas2026/shared/theme'

console.log(renderToStaticMarkup(<main>
  <AtlasTextButton>Save</AtlasTextButton><AtlasCloseButton/><AtlasTextLink href="#">Open</AtlasTextLink>
  <AtlasStatusPill>System default</AtlasStatusPill>
  <ZCodeBadge value="T4+" {...TIER_BADGE_COLORS.t4plus} size="compact"/>
  <AtlasTextButton style={{'--button-border-color': SP_COLORS.yellow}}>Readiness</AtlasTextButton>
  <Input/><Textarea/><Select><SelectTrigger>Choose</SelectTrigger></Select>
  <input className="atlas-admin-input"/><input className="atlas-input"/>
  <Sidebar accountSettings={{fullName: 'Example', organization: ''}} canManageSystemSettings
    activeSection="matrix-person-roles" onSelectSection={() => {}} portalMessage={null} registryError={null}/>
</main>))
"""


def main():
    css, = (ROOT / "dist/assets").glob("index-*.css")
    bundle = subprocess.run([ROOT / "node_modules/.bin/esbuild", "--bundle", "--loader=jsx",
                             "--format=cjs", "--platform=node", "--alias:@=./src",
                             "--define:import.meta.env={}", "--log-level=error"],
                            input=COMPONENTS, cwd=ROOT, text=True, capture_output=True)
    if bundle.returncode:
        raise RuntimeError(bundle.stderr)
    html = subprocess.check_output(["node"], input=bundle.stdout, cwd=ROOT, text=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL", "chrome") or None)
        page = browser.new_page(offline=True)
        page.set_content(html)
        page.add_style_tag(content=css.read_text())
        active = page.locator('[aria-current="page"]')
        for control in [page.get_by_text("Save", exact=True), page.get_by_role("button", name="close"),
                        page.get_by_role("link", name="Open"), page.get_by_text("System default"), active]:
            expect(control).to_have_css("background-color", WHITE)
            expect(control).to_have_css("color", BLACK)
        expect(active.locator("small")).to_have_css("color", BLACK)
        tier = page.get_by_text("T4+", exact=True)
        expect(tier).to_have_css("background-color", BLACK)
        expect(tier).to_have_css("color", WHITE)
        parent = page.get_by_role("button", name="People & tiers", exact=False)
        expect(parent.locator("small")).to_have_css("color", WHITE)
        expect(page.get_by_text("Readiness", exact=True)).to_have_css("background-color", "rgb(252, 192, 26)")
        for control in page.locator("input,textarea,[role=combobox]").all():
            control.focus()
            expect(control).to_have_css("border-top-color", WHITE)
            expect(control).not_to_have_css("box-shadow", "none")
        browser.close()
    print("PASS: shared buttons, icons, links, pills, navigation descriptions, focus rings and semantic accent")


if __name__ == "__main__":
    main()
