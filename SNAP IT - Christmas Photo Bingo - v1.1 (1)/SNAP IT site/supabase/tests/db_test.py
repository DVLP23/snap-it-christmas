"""Exercise the SNAP IT! database functions as real Supabase roles would call them."""
import json, uuid, threading, psycopg2

DSN = "host=/tmp/pg port=5499 user=postgres dbname=t"
HOST, P1, P2, P3, TV, STRANGER = (str(uuid.uuid4()) for _ in range(6))
ok = 0

def call(user, sql, args=(), anon=False, email=None, role="authenticated"):
    c = psycopg2.connect(DSN); c.autocommit = False; cur = c.cursor()
    claims = {"sub": user, "role": role, "is_anonymous": anon}
    if email: claims["email"] = email
    cur.execute("set local role " + role); cur.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
    try:
        cur.execute(sql, args); r = cur.fetchone()[0] if cur.description else None; c.commit(); return r
    except Exception as e:
        c.rollback(); return e
    finally:
        c.close()

def expect(cond, label):
    global ok
    if not cond: raise SystemExit("FAIL: " + label)
    ok += 1; print("ok -", label)

err = lambda r: isinstance(r, Exception)
msg = lambda r: str(r).split("\n")[0]

r = call(P1, "select snap_create_event('x')", anon=True)
expect(err(r) and "sign in" in msg(r), "a guest (anonymous) cannot host")
r = call(HOST, "select snap_create_event('x')", email="host@example.com")
expect(err(r) and "Terms" in msg(r), "a host must accept the Terms before creating an event")
expect(err(call(P1, "select snap_accept_terms('Ana','v1','text')", anon=True)), "guests cannot accept host Terms")
call(HOST, "select snap_accept_terms('Holly Host','v1','TERMS TEXT')", email="host@example.com")
expect(call(HOST, "select snap_terms_status('v1')", email="host@example.com")["accepted"], "Terms acceptance is recorded")
ev = call(HOST, "select snap_create_event('Smith Family Christmas')", email="host@example.com")
E, CODE = ev["id"], ev["code"]
expect(len(CODE) == 6, f"event created with code {CODE}")
expect(err(call(HOST, "select count(*) from sn_events")), "tables cannot be read directly")

look = call(P1, "select snap_lookup(%s)", (CODE.lower(),), anon=True)
expect(look["name"] == "Smith Family Christmas", "lookup by code (any case)")
expect(err(call(P1, "select snap_join(%s,'Ana',null,'{}')", (CODE,), anon=True)), "joining needs the photo agreement")
cons = json.dumps({"host_view": True, "share": True})
expect(err(call(P1, "select snap_join(%s,'Ana',null,%s)", (CODE, json.dumps({"host_view": True, "minor": True})), anon=True)), "under-18 needs guardian consent")
j1 = call(P1, "select snap_join(%s,'Ana',null,%s)", (CODE, cons), anon=True)
expect(j1["name"] == "Ana", "player joins with a name")
expect(err(call(P2, "select snap_join(%s,' ana ',null,%s)", (CODE, cons), anon=True)), "duplicate names are refused")
j1b = call(P1, "select snap_join(%s,'Ana',null,%s)", (CODE, cons), anon=True)
expect(j1b["player_id"] == j1["player_id"], "rejoining from the same device gets the same player")
added = call(HOST, "select snap_host(%s,'add_player','{\"name\":\"Lolo Ben\",\"team\":\"Red\"}')", (E,))
look = call(P2, "select snap_lookup(%s)", (CODE,), anon=True)
expect([n["name"] for n in look["names"]] == ["Lolo Ben"], "host-added names show in the join list")
j2 = call(P2, "select snap_join(%s,'',%s,%s)", (CODE, added["id"], json.dumps({"host_view": True, "share": False})), anon=True)
expect(j2["name"] == "Lolo Ben", "a player claims a host-added name")
expect(err(call(P3, "select snap_join(%s,'',%s,%s)", (CODE, added["id"], cons), anon=True)), "a claimed name cannot be claimed twice")
j3 = call(P3, "select snap_join(%s,'Mia',null,%s)", (CODE, cons), anon=True)
expect(err(call(P1, "select snap_host(%s,'event','{}')", (E,), anon=True)), "players cannot use host actions")
expect(err(call(STRANGER, "select snap_state(%s)", (E,), anon=True)), "outsiders cannot read the game")

# round: 3x3, any line, free centre
lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
pat = {"key": "line", "name": "Any line", "sets": lines}
rd = call(HOST, "select snap_host(%s,'save_round',%s)", (E, json.dumps({"title": "Round 1", "prize": "Gift card", "size": 3, "pattern": pat, "free_space": True})))
cell = lambda i: {"id": f"c{i}", "t": f"Challenge {i}", "i": "📸"}
card = [cell(i) for i in range(9)]; card[4] = {"free": True, "t": "FREE"}
P = {j1["player_id"]: card, j2["player_id"]: card, j3["player_id"]: card}
st = call(P1, "select snap_state(%s)", (E,), anon=True)
expect(st["round"] is None and st["card"] is None, "players cannot see an unreleased round")
rel = call(HOST, "select snap_host(%s,'release',%s)", (E, json.dumps({"round_id": rd["id"], "cards": P})))
expect(rel["cards"] == 3, "release makes a card for every player")
R = rd["id"]
path = lambda p, n: f"{E}/{p}/{n}.jpg"
expect(err(call(P1, "select snap_photo(%s,0,%s,'h0',now())", (R, path(j1["player_id"], "a")), anon=True)), "no photos before the host starts")
call(HOST, "select snap_host(%s,'start',%s)", (E, json.dumps({"round_id": R})))
expect(err(call(P1, "select snap_photo(%s,0,%s,'h0',now())", (R, path(j2["player_id"], "a")), anon=True)), "a player cannot file a photo in someone else's folder")
expect(err(call(P1, "select snap_photo(%s,4,%s,'h0',now())", (R, path(j1["player_id"], "a")), anon=True)), "the free space takes no photo")
call(P1, "select snap_photo(%s,0,%s,'h0',now())", (R, path(j1["player_id"], "a")), anon=True)
expect(err(call(P1, "select snap_photo(%s,1,%s,'h0',now())", (R, path(j1["player_id"], "b")), anon=True)), "the same photo cannot be reused on one card")
expect(err(call(P1, "select snap_submit(%s)", (R,), anon=True)), "bingo is refused until the pattern is complete")
st = call(P1, "select snap_state(%s)", (E,), anon=True)
expect(st["card"]["progress"]["done"] == 2 and st["card"]["progress"]["need"] == 3, "progress counts the free space: 2 of 3")
call(P1, "select snap_photo(%s,8,%s,'h8',now())", (R, path(j1["player_id"], "c")), anon=True)  # 0,4,8 diagonal
for c_, h in ((2, "x2"), (6, "x6")): call(P3, "select snap_photo(%s,%s,%s,%s,now())", (R, c_, path(j3["player_id"], h), h), anon=True)

# both players shout BINGO at the same moment
res = {}
def sub(u, k): res[k] = call(u, "select snap_submit(%s)", (R,), anon=True)
ts = [threading.Thread(target=sub, args=(P1, "ana")), threading.Thread(target=sub, args=(P3, "mia"))]
[t.start() for t in ts]; [t.join() for t in ts]
expect(not err(res["ana"]) and not err(res["mia"]), "simultaneous submissions are both recorded")
expect(res["ana"]["submitted_at"] != res["mia"]["submitted_at"] or res["ana"]["ref"] != res["mia"]["ref"], "each gets its own reference and server time")
expect(err(call(P1, "select snap_submit(%s)", (R,), anon=True)), "no double submission while one is pending")
hs = call(HOST, "select snap_state(%s)", (E,))
q = hs["submissions"]
expect(len(q) == 2 and q[0]["submitted_at"] <= q[1]["submitted_at"], "host queue is in server-time order")
ps = call(P2, "select snap_state(%s)", (E,), anon=True)
expect(all(s["player_id"] == j2["player_id"] for s in ps["submissions"]), "players only see their own submissions")
first = q[0]
call(HOST, "select snap_host(%s,'review',%s)", (E, json.dumps({"id": first["id"], "decision": "correction", "note": "Square 1 is blurry"})))
second = q[1]
call(HOST, "select snap_host(%s,'review',%s)", (E, json.dumps({"id": second["id"], "decision": "approve"})))
hs = call(HOST, "select snap_state(%s)", (E,))
expect(hs["round"]["status"] == "ended" and hs["round"]["winner_id"] == second["player_id"], "approving declares the winner and ends the round")
expect(err(call(HOST, "select snap_host(%s,'review',%s)", (E, json.dumps({"id": first["id"], "decision": "approve"})))), "a second winner is refused")
expect(err(call(P1, "select snap_submit(%s)", (R,), anon=True)), "no submissions after the round ends")

# storage rules
def obj(user, op, name, anon=True):
    if op == "insert": return call(user, "insert into storage.objects(bucket_id,name) values('snapit',%s) returning name", (name,), anon=anon)
    return call(user, "select count(*) from storage.objects where bucket_id='snapit' and name=%s", (name,), anon=anon)
expect(not err(obj(P1, "insert", path(j1["player_id"], "zz"))), "a player can upload to their own folder")
expect(err(obj(P1, "insert", path(j2["player_id"], "zz"))), "a player cannot upload to another player's folder")
expect(err(obj(STRANGER, "insert", path(j1["player_id"], "yy"))), "outsiders cannot upload")
for pth in (path(j1["player_id"], "a"), path(j2["player_id"], "secret"), path(j3["player_id"], "x2")):
    call(HOST, "insert into storage.objects(bucket_id,name) values('snapit',%s) returning name", (pth,), anon=False)
call(P2, "select snap_photo_remove(%s,0)", (R,), anon=True)
expect(obj(P3, "select", path(j1["player_id"], "a")) == 1, "players see shared photos of others (Ana agreed to share)")
expect(obj(P1, "select", path(j2["player_id"], "secret")) == 0, "photos of a player who did not agree to share stay private")
expect(obj(STRANGER, "select", path(j1["player_id"], "a")) == 0, "outsiders see no photos")
expect(obj(HOST, "select", path(j2["player_id"], "secret"), anon=False) == 1, "the host sees every photo")

# TV
expect(err(call(TV, "select snap_join_tv(%s,'nope')", (CODE,), anon=True)), "TV needs the secret key")
key = hs["event"]["tv_key"]
call(TV, "select snap_join_tv(%s,%s)", (CODE, key), anon=True)
tv = call(TV, "select snap_state(%s)", (E,), anon=True)
expect(tv["role"] == "viewer" and "tv_key" not in tv["event"], "TV joins as a viewer and never sees the key")
call(HOST, "select snap_host(%s,'event',%s)", (E, json.dumps({"settings": {"tv_photos": False, "tv_ranks": False}})))
tv = call(TV, "select snap_state(%s)", (E,), anon=True)
expect("board" not in (tv["round"] or {}) and "approved" not in (tv["round"] or {}), "TV hides photos and rankings when the host says so")
ex = call(HOST, "select snap_export(%s)", (E,))
expect(len(ex["rounds"]) == 1 and len(ex["submissions"]) == 2, "export has rounds and submissions")
expect(err(call(P1, "select snap_export(%s)", (E,), anon=True)), "players cannot export")
# ---- owner, licences, cleanup ----
OWNER = str(uuid.uuid4())
expect(err(call(HOST, "select snap_owner_overview()", email="host@example.com")), "hosts cannot open the owner page")
c0 = psycopg2.connect(DSN); c0.autocommit = True; c0.cursor().execute("insert into sn_owners(email) values('boss@example.com')"); c0.close()
ov = call(OWNER, "select snap_owner_overview()", email="Boss@Example.com")
expect(not err(ov) and len(ov["events"]) == 1 and ov["events"][0]["host"] == "host@example.com", "the owner sees every event and its host")
call(OWNER, "select snap_owner('require_license','{\"on\":true}')", email="boss@example.com")
NEWH = str(uuid.uuid4()); call(NEWH, "select snap_accept_terms('New Host','v1','T')", email="new@example.com")
r = call(NEWH, "select snap_create_event('Nope')", email="new@example.com")
expect(err(r) and "licence" in msg(r), "with licences on, an unlisted email cannot host")
call(OWNER, "select snap_owner('add_license','{\"email\":\"New@Example.com\",\"note\":\"Etsy order 12\"}')", email="boss@example.com")
expect(not err(call(NEWH, "select snap_create_event('Yes')", email="new@example.com")), "after the owner adds the email, it can host")
expect(err(call(HOST, "select snap_owner('add_license','{\"email\":\"x@y.com\"}')", email="host@example.com")), "hosts cannot add licences")
# cleanup: nothing is due yet; push the event's activity back 40 days and it becomes due
expect(call(OWNER, "select snap_cleanup_list()", email="boss@example.com") == [], "no event is due for cleanup yet")
c0 = psycopg2.connect(DSN); c0.autocommit = True; k = c0.cursor()
k.execute("update sn_events set created_at = now() - interval '40 days' where id = %s", (E,))
k.execute("update sn_photos set uploaded_at = now() - interval '40 days' where round_id = %s", (R,))
k.execute("update sn_rounds set released_at = now() - interval '40 days', started_at = now() - interval '40 days', ended_at = now() - interval '40 days' where event_id = %s", (E,)); c0.close()
due = call(SERVICE := str(uuid.uuid4()), "select snap_cleanup_list()", role="service_role")
expect(not err(due) and len(due) == 1 and due[0]["event_id"] == E and len(due[0]["paths"]) >= 3, "the daily job finds the expired event and its files")
expect(err(call(P1, "select snap_cleanup_list()", anon=True)), "players cannot run cleanup")
call(SERVICE, "select snap_cleanup_done(%s)", (E,), role="service_role")
hs = call(HOST, "select snap_state(%s)", (E,), email="host@example.com")
expect(hs["event"]["status"] == "closed" and len(hs["submissions"]) == 2 and hs["rounds"][0]["winner"], "after cleanup the results and winners are kept")
expect(call(HOST, "select jsonb_array_length(snap_gallery(%s))", (E,), email="host@example.com") == 0, "after cleanup no photos remain")
expect(call(OWNER, "select snap_cleanup_list()", email="boss@example.com") == [], "a cleaned event is not cleaned twice")
DEL = "with d as (delete from storage.objects where bucket_id='snapit' and name=%s returning 1) select count(*) from d"
expect(call(P3, DEL, (path(j2["player_id"], "secret"),), anon=True) == 0, "a player cannot delete someone else's file")
expect(call(OWNER, DEL, (path(j2["player_id"], "secret"),), email="boss@example.com") == 1, "the owner may delete any SNAP IT! file")
print(f"\nALL {ok} CHECKS PASSED")
