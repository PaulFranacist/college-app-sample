"""Runs on GitHub every few hours (see .github/workflows/update.yml), and can be run by hand.
1. Copies the courses that can be booked now from the college shop into data/courses.json
   (the shop doesn't let the app read it directly).
2. Spots new blog posts, news posts and podcast episodes on the website and, if the
   notification service is set up, sends one notification for each to the students who chose that topic.
Uses only Python's standard library."""
import json, os, re, sys, html, urllib.request, datetime, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://www.therapeutic-shamanism.co.uk"
UA = {"User-Agent": "ThreeRavensCollegeApp/1.0"}
MONTHS = {m: i for i, m in enumerate(["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"], 1)}

def get_json(path):
    with urllib.request.urlopen(urllib.request.Request(SITE + path, headers=UA), timeout=40) as r:
        return json.loads(r.read().decode("utf-8"))

def start_key(name):
    """Sort key from the month and year in a product name, e.g. 'First Steps – April 2027'."""
    m = re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b[^0-9]{0,14}?(20\d\d)", name, re.I)
    if not m:
        return "9999-99"
    return f"{m.group(2)}-{MONTHS[m.group(1).lower()]:02d}"

def update_courses():
    items = get_json("/wp-json/wc/store/v1/products?per_page=100&orderby=date&order=desc")
    today = datetime.date.today().strftime("%Y-%m")
    out = []
    for p in items:
        if not (p.get("is_purchasable") and p.get("is_in_stock")):
            continue
        name = html.unescape(p["name"]).strip()
        if re.search(r"\btest\b|^discounted\b", name, re.I):
            continue   # test items and hidden discount offers
        key = start_key(name)
        if key != "9999-99" and key < today:
            continue
        minor = int(p["prices"].get("currency_minor_unit", 2))
        price = int(p["prices"]["price"]) / (10 ** minor)
        out.append({"name": name, "price": f"£{price:g}", "url": p["permalink"], "start": key})
    out.sort(key=lambda c: (c["start"], c["name"]))
    data = {"updated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "courses": out}
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "courses.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"courses: {len(out)} bookable")

def newest():
    """Newest item of each kind: id, title, link."""
    found = {}
    for kind, path in [("blog", "/wp-json/wp/v2/blog?per_page=1&_fields=id,title,link"),
                       ("college", "/wp-json/wp/v2/news?per_page=1&_fields=id,title,link"),
                       ("podcast", "/wp-json/wp/v2/pages?parent=122006&per_page=10&orderby=date&order=desc&_fields=id,title,link")]:
        for x in get_json(path):
            title = html.unescape(re.sub("<[^>]+>", "", x["title"]["rendered"])).strip()
            if kind == "podcast" and not title.lower().startswith("episode"):
                continue
            found[kind] = {"id": x["id"], "title": title, "link": x["link"]}
            break
    return found

HEADINGS = {"blog": "New on the blog", "college": "College news", "podcast": "New podcast episode"}

def send(kind, item):
    app_id, key = os.environ.get("ONESIGNAL_APP_ID"), os.environ.get("ONESIGNAL_API_KEY")
    if not (app_id and key):
        print(f"would notify ({kind}): {item['title']} — notification service not set up yet")
        return
    body = {"app_id": app_id, "target_channel": "push",
            "headings": {"en": HEADINGS[kind]}, "contents": {"en": item["title"]}, "url": item["link"],
            "filters": [{"field": "tag", "key": kind, "relation": "=", "value": "1"}]}
    req = urllib.request.Request("https://api.onesignal.com/notifications?c=push", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "Authorization": f"Key {key}"}, method="POST")
    with urllib.request.urlopen(req, timeout=40) as r:
        print(f"notified ({kind}): {item['title']} — {r.status}")

def check_new():
    state_file = ROOT / "data" / "state.json"
    state = json.loads(state_file.read_text(encoding="utf-8")) if state_file.exists() else {}
    first_run = not state
    for kind, item in newest().items():
        if state.get(kind) != item["id"]:
            if not first_run:
                send(kind, item)
            state[kind] = item["id"]
    state_file.write_text(json.dumps(state, indent=1), encoding="utf-8")

if __name__ == "__main__":
    update_courses()
    if "--no-notify" not in sys.argv:
        check_new()
