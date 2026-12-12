"""Stand-in for Supabase: runs the app's RPC and storage calls against a local Postgres with the same rules."""
import json, sys, psycopg2, psycopg2.extras
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote, parse_qs
DSN = "host=/tmp/pg port=5499 user=postgres dbname=t"
FILES = {}
def run(claims, sql, args=()):
    c = psycopg2.connect(DSN); cur = c.cursor()
    try:
        role = claims.get("role", "authenticated")
        cur.execute("set local role " + ("service_role" if role == "service_role" else "authenticated"))
        cur.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
        cur.execute(sql, args); r = cur.fetchall() if cur.description else None; c.commit(); return r, None
    except Exception as e:
        c.rollback(); return None, str(e).split("\n")[0].replace("ERROR:  ", "")
    finally: c.close()
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Access-Control-Allow-Headers", "*"); self.send_header("Access-Control-Allow-Methods", "*")
    def out(self, code, obj, ctype="application/json"):
        b = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
        self.send_response(code); self.cors(); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def claims(self): return json.loads(self.headers.get("X-Claims") or "{}")
    def body(self): n = int(self.headers.get("Content-Length") or 0); return self.rfile.read(n) if n else b""
    def do_GET(self):
        u = urlparse(self.path)
        if u.path.startswith("/file/"):
            p = unquote(u.path[6:]); b = FILES.get(p)
            return self.out(200, b, "image/jpeg") if b else self.out(404, {"message": "gone"})
        if u.path == "/storage/list":
            pre = parse_qs(u.query)["prefix"][0]; r, e = run(self.claims(), "select name from storage.objects where bucket_id='snapit' and name like %s", (pre + "/%",))
            return self.out(200, [x[0] for x in r or []])
        self.out(404, {})
    def do_POST(self):
        u = urlparse(self.path)
        if u.path.startswith("/rpc/"):
            fn = u.path[5:]; args = json.loads(self.body() or b"{}")
            names = list(args.keys()); vals = [psycopg2.extras.Json(v) if isinstance(v, (dict, list)) else v for v in args.values()]
            sql = f"select to_jsonb(public.{fn}(" + ", ".join(f"{k} => %s" for k in names) + "))"
            r, e = run(self.claims(), sql, vals)
            return self.out(400, {"message": e}) if e else self.out(200, r[0][0])
        if u.path == "/storage/upload":
            p = parse_qs(u.query)["path"][0]; data = self.body()
            r, e = run(self.claims(), "insert into storage.objects(bucket_id,name,metadata) values('snapit',%s,%s) returning name", (p, json.dumps({"size": len(data)})))
            if e and "duplicate" not in e:
                return self.out(403, {"message": "new row violates row-level security policy" if "security" in e else e})
            FILES[p] = data; return self.out(200, {"path": p})
        if u.path == "/storage/remove":
            paths = json.loads(self.body()); gone = []
            for p in paths:
                r, e = run(self.claims(), "with d as (delete from storage.objects where bucket_id='snapit' and name=%s returning name) select name from d", (p,))
                if r: gone.append(p); FILES.pop(p, None)
            return self.out(200, gone)
        self.out(404, {})
ThreadingHTTPServer(("127.0.0.1", 8899), H).serve_forever()
