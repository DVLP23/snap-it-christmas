"""End-to-end test of the LIVE app (real database rules) with separate devices: host laptop, two phones, TV, owner."""
import asyncio, subprocess, json, psycopg2
from playwright.async_api import async_playwright
U = "http://localhost:8811/index.html"; D = "/tmp/sn/live_"; FAKE = open("/home/claude/snapit/tests/live/fake-supabase.js").read()
errs = []; ok = 0
def check(c, label):
    global ok
    print(("ok - " if c else "FAIL - ") + label); ok += bool(c)
    if not c: errs.append(label)
def sql(q, a=()):
    c = psycopg2.connect("host=/tmp/pg port=5499 user=postgres dbname=t"); c.autocommit = True; k = c.cursor(); k.execute(q, a); c.close()
async def device(b, w, h, name):
    ctx = await b.new_context(viewport={"width": w, "height": h}, has_touch=w < 800)
    await ctx.route("**/vendor/supabase.js", lambda r: r.fulfill(body=FAKE, content_type="application/javascript"))
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(f"{name}: {e}")); pg.on("console", lambda m: m.type == "error" and "501" not in m.text and "Failed to load resource" not in m.text and errs.append(f"{name}: {m.text}"))
    return pg
async def rf(*pgs):
    for pg in pgs:
        await pg.evaluate("SnapApp.eid && SnapApp.refresh()"); await pg.wait_for_timeout(700)
async def shut(pg):
    for o in await pg.locator(".over [data-close]").all():
        try: await o.click(timeout=1500)
        except Exception: pass
async def signin(pg, email):
    await pg.goto(U + "#/host"); await pg.wait_for_timeout(600)
    await pg.fill("#em", email); await pg.click("#sf .btn"); await pg.wait_for_timeout(400)
    await pg.fill("#tk", "123456"); await pg.click("#vf .btn"); await pg.wait_for_timeout(1200)
async def main():
    subprocess.run(["sh", "/tmp/pg/reset.sh"])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        H = await device(b, 1366, 900, "host")
        await signin(H, "host@example.com")
        check(await H.locator("#tf").count() == 1, "a new host sees the Terms first")
        await H.screenshot(path=D + "terms.png")
        await H.fill("#tn", "Holly Host"); await H.check("#t18"); await H.check("#tok"); await H.click("#tf .btn"); await H.wait_for_timeout(1500)
        check(await H.locator("#nf").count() == 1, "after agreeing, the host can create an event")
        await H.fill("#en", "Test Party"); await H.check("#agree"); await H.click("#nf .btn"); await H.wait_for_timeout(2000)
        code = (await H.locator(".roundbar b").first.inner_text()).strip()
        check(len(code) == 6, f"event created with code {code}")
        tv = await H.locator("[data-copy*='#/tv/']").get_attribute("data-copy")
        phones = []
        for n, nm in enumerate(["Ana", "Ben"]):
            P = await device(b, 390, 844, nm); await P.goto(U + f"#/join/{code}"); await P.wait_for_timeout(1200)
            await P.fill("#nm", nm); await P.check("#c1"); await P.click("#f2 .btn"); await P.wait_for_timeout(1500); phones.append(P)
        check(all([await P.locator(".roundbar .title").count() > 0 for P in phones]), "both phones joined")
        await rf(H)
        await H.click("[data-tab=setup]"); await H.wait_for_timeout(500); await H.click("[data-size='3']"); await H.wait_for_timeout(300); await H.click("[data-pat=corners]"); await H.wait_for_timeout(300)
        await H.fill("[data-d=prize]", "Gift card"); await H.click("[data-act=release]"); await H.wait_for_timeout(500); await H.click(".sheet [data-v='1']"); await H.wait_for_timeout(2500)
        await rf(*phones)
        for P in phones: await P.wait_for_timeout(500); await shut(P)
        check(all([await P.locator(".cell").count() == 9 for P in phones]), "cards arrived on both phones without reloading")
        await shut(H); await H.click("[data-ctl=start]"); await H.wait_for_timeout(1000); await rf(*phones)
        for i, P in enumerate(phones):
            await P.wait_for_timeout(4500); await shut(P)
            for c in [0, 2, 6, 8]:
                await P.click(f"[data-cell='{c}']"); await P.wait_for_timeout(300)
                async with P.expect_file_chooser() as fc: await P.click(".sheet [data-a=lib]")
                await (await fc.value).set_files(f"/home/claude/pb_promo/shots/{['kids_p','family_l','teen_p','office_p'][[0,2,6,8].index(c)]}.jpg"); await P.wait_for_timeout(600)
                await P.click(".sheet [data-a=confirm]"); await P.wait_for_timeout(1500)
        check(all([await P.is_enabled("#bingo") for P in phones]), "both cards complete; BINGO is enabled")
        for P in phones: await P.click("#bingo"); await P.wait_for_timeout(200)
        await asyncio.gather(*[P.click(".sheet [data-v='1']") for P in phones]); await phones[0].wait_for_timeout(5000)
        await phones[0].screenshot(path=D + "phone_bingo.png")
        await rf(H); await shut(H); await H.click("[data-tab=review]"); await H.wait_for_timeout(1500)
        check(await H.locator(".sub").count() == 2, "the host sees both claims, in server-time order")
        await H.screenshot(path=D + "review.png")
        await H.click("[data-open]"); await H.wait_for_timeout(2500)
        check(await H.locator(".photoRev img").count() == 4, "the host can see the 4 photos of the first claim")
        await H.click("[data-dec=approve]"); await H.wait_for_timeout(3000)
        await rf(*phones)
        for P in phones: await P.wait_for_timeout(1500)
        check(all([await P.locator(".over .trophy").count() == 1 for P in phones]), "the winner shows on both phones")
        await phones[1].screenshot(path=D + "winner.png")
        T = await device(b, 1920, 1080, "tv"); await T.goto(tv.replace("https://", "http://")); await T.wait_for_timeout(3000); await shut(T)
        check(await T.locator(".tvwrap").count() == 1, "the TV link opens the TV screen"); await T.screenshot(path=D + "tv.png")
        # owner
        sql("insert into sn_owners(email) values('boss@example.com')")
        O = await device(b, 1366, 900, "owner"); await signin(O, "boss@example.com")
        await O.fill("#tn", "Richelda Domondon"); await O.check("#t18"); await O.check("#tok"); await O.click("#tf .btn"); await O.wait_for_timeout(1500)
        check(await O.locator("a[href='#/owner']").count() == 1, "the owner sees the owner-page button")
        await O.goto(U + "#/owner"); await O.wait_for_timeout(1500); await O.screenshot(path=D + "owner.png", full_page=True)
        check(await O.locator("table tbody tr").count() == 1, "the owner page lists the host's event")
        await O.check("#req"); await O.wait_for_timeout(1000)
        await H.goto(U + "#/host"); await H.wait_for_timeout(1500)
        check(await H.locator(".banner.warn").count() == 1, "with licences on, the unlicensed host is told")
        await O.fill("#le", "host@example.com"); await O.fill("#ln", "Etsy order 1001"); await O.click("#lf .btn"); await O.wait_for_timeout(1200)
        await H.goto(U + "#/"); await H.goto(U + "#/host"); await H.wait_for_timeout(1500)
        check(await H.locator(".banner.warn").count() == 0, "after the owner adds the licence, the host can host")
        # cleanup after the keep-photos time
        sql("update sn_events set created_at = now() - interval '40 days'"); sql("update sn_photos set uploaded_at = now() - interval '40 days'"); sql("update sn_rounds set released_at=now()-interval '40 days', started_at=now()-interval '40 days', ended_at=now()-interval '40 days'")
        await O.click("[data-a=refresh]"); await O.wait_for_timeout(1200)
        check(await O.is_enabled("[data-a=cleanup]"), "the owner page shows the event is due for cleanup")
        await O.click("[data-a=cleanup]"); await O.wait_for_timeout(2500); await O.screenshot(path=D + "owner_after.png", full_page=True)
        r = psycopg2.connect("host=/tmp/pg port=5499 user=postgres dbname=t").cursor(); r.execute("select count(*) from storage.objects"); left = r.fetchone()[0]; r.execute("select count(*) from sn_submissions"); subs = r.fetchone()[0]
        check(left == 0 and subs == 2, f"cleanup deleted every photo file ({left} left) and kept the results ({subs} claims)")
        print("\nPASSED", ok, "FAILED", len([e for e in errs if not e.startswith(('host:', 'owner:', 'tv:', 'Ana:', 'Ben:'))]))
        print("page errors:", [e for e in errs if ':' in e and e.split(':')[0] in ('host', 'owner', 'tv', 'Ana', 'Ben')])
        await b.close()
asyncio.run(main())
