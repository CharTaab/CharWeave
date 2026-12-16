"""The redesigned CharWeave screens, built from ui/charweave.css on tokens/chartaab.css, shown in a browser window.

    python screens.py -> screens/html/*.html, build/jobs/screens.json     then: node capture.mjs build/jobs/screens.json

Every screen fixes something in ui-inventory.md; the guidelines say which.
"""
from __future__ import annotations

import json

import segno

from cw import ROOT, n, write
from logo import symbol, word_shape
from outline import shape_d

W, H = 1440, 900
SPRITE = None


def sprite():
    global SPRITE
    if SPRITE is None:
        SPRITE = (ROOT / "icons" / "icons.svg").read_text(encoding="utf-8")
    return SPRITE


def ic(name, cls="i"):
    return f'<svg class="{cls}" aria-hidden="true"><use href="#cw-{name}"/></svg>'


def sym(px, small=False):
    return f'<svg viewBox="0 0 1024 1024" width="{px}" height="{px}" aria-hidden="true">{symbol(1024, small=small)}</svg>'


_W = None


def word(cls="word"):
    global _W
    if _W is None:
        g, _ = word_shape()
        _W = (shape_d(g), g.bounds)
    d, b = _W
    return f'<svg class="{cls}" viewBox="{n(b[0] - 6)} -276 {n(b[2] - b[0] + 12)} 300" aria-label="CharWeave"><path d="{d}" fill="currentColor" fill-rule="evenodd"/></svg>'


PEOPLE = {"NA": ("Nima Ahmadi", "nima", 1), "SK": ("Sara Karimi", "sara", 2), "LR": ("Leila Rezaei", "leila", 3), "MS": ("Mahdi Salehi", "mahdi", 4),
          "AH": ("Arash Hosseini", "arash", 5), "ZM": ("Zahra Moradi", "zahra", 6)}


def av(i, lg=False):
    return f'<span class="av t{PEOPLE[i][2]}{" lg" if lg else ""}" title="{PEOPLE[i][0]}">{i}</span>'


# ---------------------------------------------------------------- the work
STAT = {"todo": ("status-todo", "Planning"), "progress": ("status-progress", "In progress"), "review": ("status-review", "Review"), "done": ("status-done", "Done")}
PRIO = {"urgent": "Urgent", "high": "High", "normal": "Normal", "low": "Low"}
COLS = [
    ("todo", "Planning", [("CP-23", "type-task", "Decide the invoice PDF layout", "normal", None, "SK"),
                          ("CP-21", "type-task", "Write the release checklist", "high", ("cal", "5 Dec"), "NA"),
                          ("CP-24", "type-story", "Let customers download past invoices", "normal", None, "LR")]),
    ("progress", "In progress", [("CP-17", "type-bug", "Fix the mobile menu close button", "urgent", ("soon", "Tomorrow"), "NA"),
                                 ("CP-19", "type-story", "Import customers from a CSV file", "normal", None, "LR")]),
    ("review", "Review", [("CP-15", "type-story", "Two-step sign-in for administrators", "high", ("cal", "3 Dec"), "SK"),
                          ("CP-20", "type-bug", "Invoice totals round to the wrong rial", "high", ("over", "2 days late"), "MS")]),
    ("done", "Done", [("CP-12", "type-task", "Map the new site structure", "normal", None, "LR"),
                      ("CP-11", "type-task", "Set up the staging server", "low", None, "MS"),
                      ("CP-9", "type-story", "Customer profile page", "normal", None, "SK")]),
]
TOTAL = sum(len(c[2]) for c in COLS)
DONE = len(COLS[-1][2])


def due(d):
    if not d:
        return ""
    kind, t = d
    if kind == "cal":
        return f'<span class="due">{ic("calendar")}{t}</span>'
    return f'<span class="due {kind}">{ic("due-soon")}{t}</span>'


def prio(p):
    return f'<span class="prio {p}">{ic("priority-" + p)}{PRIO[p]}</span>'


def pill(k):
    icon, label = STAT[k]
    return f'<span class="pill {k}">{ic(icon)}{label}</span>'


def card(c, sel=False, landed=False):
    key, typ, title, p, d, who = c
    cls = "card" + (" sel" if sel else "") + (" landed" if landed else "")
    return (f'<div class="{cls}"><div class="row1">{ic(typ)}<span class="key">{key}</span><span class="more">{ic("more")}</span></div>'
            f'<div class="title">{title}</div><div class="row2">{prio(p)}{due(d)}{av(who)}</div></div>')


def board(sel=None, landed=None, extra_col=""):
    out = []
    for kind, name, cards in COLS:
        head = f'<div class="col-head">{ic(STAT[kind][0])}<b>{name}</b><span class="n">{len(cards)}</span><span class="icon-btn" style="inline-size:28px;block-size:28px">{ic("plus")}</span></div>'
        cs = "".join(card(c, sel == c[0], landed == c[0]) for c in cards)
        out.append(f'<section class="col {kind}">{head}{cs}<span class="add-card">{ic("plus")}New issue</span></section>')
    return f'<div class="board">{"".join(out)}{extra_col}</div>'


def weave():
    cells = "".join(f'<i class="{"done" if i < DONE else ""}"></i>' for i in range(TOTAL))
    return f'<div class="weave"><span class="strip" aria-hidden="true">{cells}</span><span>{DONE} of {TOTAL} issues done</span></div>'


# ---------------------------------------------------------------- the shell
def sidebar(active="CP", foot=None):
    projects = [("CP", "Customer portal", 10), ("PY", "Payroll 1405", 24), ("IT", "Internal tools", 7)]
    pl = "".join(f'<a class="nav-item{" on" if k == active else ""}"><span class="pk">{k}</span><span>{t}</span><span class="count">{c}</span></a>' for k, t, c in projects)
    nav = "".join(f'<a class="nav-item{" on" if foot == k else ""}">{ic(i, "i i20")}<span>{t}</span></a>' for k, i, t in
                  (("members", "members", "Members"), ("teams", "team", "Teams"), ("admin", "admin", "Administration")))
    return (f'<aside class="sb"><a class="brand">{sym(24)}{word()}</a>'
            f'<div class="ws"><span class="tile">C</span><span class="t"><small>Workspace</small><b>Chartaab</b></span>{ic("chevron-down")}</div>'
            f'<div class="nav-label"><span>Projects</span><span class="icon-btn" style="inline-size:28px;block-size:28px" title="New project">{ic("plus")}</span></div>{pl}'
            f'<span class="spacer"></span>{nav}</aside>')


def topbar(crumbs, search=True, search_on=False, q=""):
    cr = " ".join(f'<a>{c}</a>{ic("chevron-right")}' for c in crumbs[:-1]) + f"<b>{crumbs[-1]}</b>"
    if search:
        inner = (f'{ic("search")}<span class="q">{q or "Search issues"}</span>' + ('<span class="spin" aria-label="Searching"></span>' if search_on else '<span class="kbd">Ctrl K</span>'))
        s = f'<span class="search{" on" if search_on else ""}">{inner}</span>'
    else:
        s = ""
    return f'<header class="top"><nav class="crumbs">{cr}</nav>{s}<span class="me">{av("NA", True)}{ic("chevron-down")}</span></header>'


def project_header(actions=True):
    act = (f'<div class="actions"><span class="btn secondary">{ic("access")}Access</span><span class="btn primary">{ic("plus")}New issue</span></div>' if actions else "")
    return (f'<div class="ph"><div><div class="meta"><span class="kchip">CP</span>{ic("lock")}<span>Only people with access can see this project</span></div>'
            f'<h1>Customer portal</h1>{weave()}</div>{act}</div>')


def tabs(on="board", tools=True, chips=""):
    t = (f'<nav class="tabs" role="tablist"><span class="tab{" on" if on == "board" else ""}">{ic("board")}Board</span>'
         f'<span class="tab{" on" if on == "list" else ""}">{ic("list")}List</span></nav>')
    if not tools:
        return t
    tb = (f'<div class="toolbar"><span class="select">{ic("filter")}All statuses{ic("chevron-down")}</span><span class="select">{ic("priority")}All priorities{ic("chevron-down")}</span>'
          f'<span class="select">{ic("person")}Anyone{ic("chevron-down")}</span><span class="select">{ic("sort")}Due date{ic("chevron-down")}</span>{chips}'
          f'<span class="grow"></span><span class="btn ghost">{ic("column-add")}Add column</span></div>')
    return t + tb


def project_page(view="board", **kw):
    body = board(**kw) if view == "board" else kw.get("table", "")
    chips = kw.get("chips", "")
    return (f'<div class="app">{sidebar()}<main class="main">{topbar(["Chartaab", "Customer portal"], search_on=kw.get("search_on", False), q=kw.get("q", ""))}'
            f'{project_header()}{tabs(view, chips=chips)}{body}</main></div>')


def browser(name, body, theme="light", title="Customer portal", url="work.chartaab.ir/customer-portal", w=W, h=H, overlay=""):
    chrome_bg = "#DEE1E6" if theme == "light" else "#1F2023"
    tab_bg = "#FFFFFF" if theme == "light" else "#35363A"
    txt = "#202124" if theme == "light" else "#E8EAED"
    html = (f'<div class="win" style="width:{w}px;height:{h}px;display:grid;grid-template-rows:42px 40px minmax(0,1fr);border-radius:10px;overflow:hidden;'
            f'box-shadow:0 0 0 1px rgba(0,0,0,.2),0 30px 70px -30px rgba(0,0,0,.55);font-family:system-ui,Segoe UI,sans-serif">'
            f'<div style="background:{chrome_bg};display:flex;align-items:flex-end;padding:0 10px;gap:8px"><span style="display:flex;gap:7px;align-self:center;margin-right:8px">'
            f'<i style="width:12px;height:12px;border-radius:50%;background:#FF5F57"></i><i style="width:12px;height:12px;border-radius:50%;background:#FEBC2E"></i><i style="width:12px;height:12px;border-radius:50%;background:#28C840"></i></span>'
            f'<span style="display:flex;align-items:center;gap:8px;height:34px;padding:0 14px;background:{tab_bg};border-radius:9px 9px 0 0;color:{txt};font-size:12.5px;min-width:240px">{sym(16, True)}<span>{title} · CharWeave</span></span></div>'
            f'<div style="background:{tab_bg};display:flex;align-items:center;padding:0 12px;border-bottom:1px solid rgba(0,0,0,.1)"><span style="flex:1;height:28px;border-radius:14px;background:{chrome_bg};display:flex;align-items:center;gap:8px;padding:0 14px;color:{txt};font-size:13px;opacity:.9">'
            f'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>{url}</span></div>'
            f'<div class="cw" style="position:relative;min-height:0;display:grid">{body}{overlay}</div></div>')
    return dict(name=name, theme=theme, w=w, h=h, html=html)


def phone(body, theme="light"):
    return (f'<div style="width:390px;height:844px;border-radius:46px;padding:12px;background:#0B0C0E;box-shadow:0 30px 70px -30px rgba(0,0,0,.55)">'
            f'<div class="cw" style="position:relative;width:366px;height:820px;border-radius:36px;overflow:hidden;display:grid;grid-template-rows:44px minmax(0,1fr)">'
            f'<div style="display:flex;justify-content:space-between;align-items:center;padding:0 26px;font:600 14px system-ui">9:41<span style="display:flex;gap:5px">'
            f'<i style="width:18px;height:10px;border-radius:2px;background:currentColor;opacity:.8"></i></span></div>{body}</div></div>')


# ---------------------------------------------------------------- overlays
def move_menu():
    cols = "".join(f'<span class="mi{" on" if k == "progress" else ""}">{ic(STAT[k][0])}{STAT[k][1]}{"<span class=hint>" + ic("check") + "</span>" if k == "progress" else ""}</span>' for k in ("todo", "progress", "review", "done"))
    main = (f'<div class="menu" style="left:{264 + 24 + 288 + 12 + 230}px;top:{415}px"><span class="mi">{ic("arrow-right")}Open<span class="hint kbd">Enter</span></span>'
            f'<span class="mi on">{ic("move")}Move to<span class="hint">{ic("chevron-right")}</span></span><span class="mi">{ic("person")}Assign<span class="hint">{ic("chevron-right")}</span></span>'
            f'<span class="mi">{ic("copy")}Copy link</span><hr><span class="mi danger">{ic("delete")}Delete issue</span></div>')
    sub = f'<div class="menu" style="left:{264 + 24 + 288 + 12 + 230 + 226}px;top:{455}px"><span class="label">Move CP-19 to</span>{cols}</div>'
    return main + sub


def toast(msg, key=None, action="Undo"):
    k = f'<span class="key">{key}</span>' if key else ""
    return f'<div class="toast" role="status">{ic("check")}<span class="grow">{k} {msg}</span><span class="act">{action}</span>{ic("close")}</div>'


def drawer():
    acts = [("SK", "<b>Sara Karimi</b> moved this from Planning to In progress", "2 hours ago"),
            ("NA", "<b>Nima Ahmadi</b> set the priority to Urgent", "Yesterday at 16:20"),
            ("SK", "<b>Sara Karimi</b> created the issue", "28 Nov at 10:05")]
    tl = "".join(f'<li>{av(a)}<p>{t}<small>{w}</small></p></li>' for a, t, w in acts)
    return (f'<div class="scrim"></div><aside class="drawer" role="dialog" aria-label="CP-17">'
            f'<div class="d-head" style="align-items:center">{ic("type-bug")}<span class="key">CP-17</span><span style="flex:1"></span>'
            f'<span class="icon-btn">{ic("copy")}</span><span class="icon-btn">{ic("more")}</span><span class="icon-btn">{ic("close")}</span></div>'
            f'<div style="padding:0 24px 20px;display:grid;gap:18px;overflow:hidden">'
            f'<h2 style="font-size:var(--size-title-3);line-height:1.2">Fix the mobile menu close button</h2>'
            f'<div style="display:flex;gap:8px"><span class="select" style="min-block-size:34px">{ic("status-progress")}In progress{ic("chevron-down")}</span><span class="btn secondary sm">{ic("edit")}Edit</span></div>'
            f'<dl class="props"><dt>Priority</dt><dd>{prio("urgent")}</dd><dt>Assignee</dt><dd>{av("NA")}Nima Ahmadi</dd>'
            f'<dt>Due</dt><dd>{due(("soon", "Tomorrow, 2 Dec"))}</dd><dt>Type</dt><dd>{ic("type-bug")}Bug</dd><dt>Reporter</dt><dd>{av("SK")}Sara Karimi</dd>'
            f'<dt>Created</dt><dd class="muted">28 Nov at 10:05</dd><dt>Updated</dt><dd class="muted">2 hours ago</dd></dl>'
            f'<div style="border-top:1px solid var(--cw-border);padding-top:16px"><p class="section-title">Description</p><p style="margin:8px 0 0;line-height:1.6;font-size:14px">On phones the close button sits under the browser\'s toolbar, so the menu can\'t be closed. Move it inside the safe area and give it a 44 px target.</p></div>'
            f'<div><p class="section-title" style="margin-bottom:12px">Activity</p><ul class="timeline">{tl}</ul></div></div></aside>')


def new_issue():
    return (f'<div class="scrim"></div><div class="dialog wide" role="dialog" aria-label="New issue">'
            f'<div class="d-head"><div style="flex:1"><h2>New issue</h2><p>In Customer portal</p></div><span class="icon-btn">{ic("close")}</span></div>'
            f'<div class="d-body"><div class="field"><label>Title</label><span class="input invalid focus">&nbsp;</span>'
            f'<span class="err">{ic("alert")}Give the issue a title, so the team can find it</span></div>'
            f'<div class="field"><span class="lab">Type</span><span class="seg"><span class="on">{ic("type-task")}Task</span><span>{ic("type-bug")}Bug</span><span>{ic("type-story")}Story</span></span></div>'
            f'<div class="row2col"><div class="field"><label>Status</label><span class="input">{ic("status-todo")}Planning<span class="end">{ic("chevron-down")}</span></span></div>'
            f'<div class="field"><label>Priority</label><span class="input">{ic("priority-normal")}Normal<span class="end">{ic("chevron-down")}</span></span></div></div>'
            f'<div class="row2col"><div class="field"><label>Assignee</label><span class="input">{av("NA")}Nima Ahmadi (you)<span class="end">{ic("chevron-down")}</span></span></div>'
            f'<div class="field"><label>Due date <span class="muted" style="font-weight:400">(optional)</span></label><span class="input ph">{ic("calendar")}No due date</span></div></div>'
            f'<div class="field"><label>Description <span class="muted" style="font-weight:400">(optional)</span></label><span class="input area ph">What should happen, and how will you know it\'s done?</span></div></div>'
            f'<div class="d-foot"><span class="left check" style="align-items:center"><span class="box"></span><span>Create another</span></span>'
            f'<span class="btn secondary">Cancel</span><span class="btn primary">Create issue</span></div></div>')


def access_dialog():
    rows = [("NA", "Administrator", True), ("SK", "Contributor", False), ("MS", "Contributor", False), ("AH", "Viewer", False)]
    lr = "".join(f'<div class="lr">{av(i, True)}<span class="grow"><b>{PEOPLE[i][0]}{" (you)" if me else ""}</b><small>@{PEOPLE[i][1]}</small></span>'
                 f'<span class="select">{r}{ic("chevron-down")}</span>' + ("" if me else f'<span class="icon-btn" title="Remove {PEOPLE[i][0]}">{ic("person-remove")}</span>') + "</div>"
                 for i, r, me in rows)
    sugg = (f'<div class="menu" style="position:absolute;left:24px;right:24px;top:82px"><span class="label">Workspace members</span>'
            f'<span class="mi on">{av("LR")}<b style="font-weight:600">Leila Rezaei</b><span class="muted">@leila</span></span>'
            f'<hr><span class="mi muted" style="font-size:var(--size-caption)">{ic("info")}Not in the list? Add them to the workspace in Members first.</span></div>')
    return (f'<div class="scrim"></div><div class="dialog wide" role="dialog" aria-label="Project access" style="position:absolute">'
            f'<div class="d-head"><div style="flex:1"><h2>Project access</h2><p>Who can see and change Customer portal. Each person needs their own access.</p></div><span class="icon-btn">{ic("close")}</span></div>'
            f'<div class="d-body" style="position:relative"><div class="field"><label>Add people</label><div style="display:flex;gap:8px">'
            f'<span class="input focus" style="flex:1">{ic("search")}le<span style="border-left:1.5px solid var(--cw-text);height:18px;margin-left:-6px"></span></span>'
            f'<span class="select" style="min-block-size:40px">Contributor{ic("chevron-down")}</span><span class="btn primary" style="min-block-size:40px">Add</span></div></div>'
            f'{sugg}<div class="list-rows" style="margin-top:4px">{lr}</div>'
            f'<div class="note"><span>{ic("info")}</span><p><b>Viewer</b> reads issues. <b>Contributor</b> also creates, edits and moves them. <b>Administrator</b> also manages access and columns.</p></div></div>'
            f'<div class="d-foot"><span class="btn secondary">Done</span></div></div>')


def remove_confirm():
    return (f'<div class="scrim"></div><div class="dialog small" role="alertdialog" aria-label="Remove access">'
            f'<div class="d-head"><div style="flex:1"><h2>Remove Sara Karimi from Customer portal?</h2>'
            f'<p>She can no longer see or change its 10 issues. Issues she created or is assigned stay as they are, and you can add her back at any time.</p></div></div>'
            f'<div class="d-foot"><span class="btn secondary">Cancel</span><span class="btn danger">{ic("person-remove")}Remove access</span></div></div>')


# ---------------------------------------------------------------- pages
def list_page(theme="light"):
    rows = [("CP-17", "type-bug", "Fix the mobile menu close button", "progress", "urgent", "NA", ("soon", "Tomorrow"), "2 hours ago"),
            ("CP-20", "type-bug", "Invoice totals round to the wrong rial", "review", "high", "MS", ("over", "2 days late"), "Yesterday"),
            ("CP-15", "type-story", "Two-step sign-in for administrators", "review", "high", "SK", ("cal", "3 Dec"), "Yesterday"),
            ("CP-21", "type-task", "Write the release checklist", "todo", "high", "NA", ("cal", "5 Dec"), "3 days ago")]
    tr = "".join(f'<tr><td><span class="issue">{ic(t)}<span class="key">{k}</span><b>{ti}</b></span></td><td>{pill(s)}</td><td>{prio(p)}</td>'
                 f'<td><span class="who">{av(w)}{PEOPLE[w][0]}</span></td><td>{due(d)}</td><td class="muted">{u}</td></tr>' for k, t, ti, s, p, w, d, u in rows)
    table = (f'<div style="padding:4px 24px 24px;overflow:auto"><table class="table"><thead><tr><th>Issue</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th><th>Updated</th></tr></thead>'
             f'<tbody>{tr}</tbody></table><p class="muted" style="margin:14px 0 0;font-size:var(--size-caption)">4 of 10 issues match. Done issues are hidden by the status filter.</p></div>')
    chips = (f'<span class="chip">Priority: Urgent, High<span class="x">{ic("close")}</span></span><span class="chip">Status: not Done<span class="x">{ic("close")}</span></span>'
             f'<span class="btn ghost sm">Clear filters</span>')
    return browser("list", project_page("list", table=table, chips=chips, search_on=True, q="inv"), theme, "List")


def teams_page():
    teams = [("Design", 4, True), ("Engineering", 9, False), ("Support", 3, False), ("Finance", 0, False)]
    tl = "".join(f'<a class="nav-item{" on" if on else ""}" style="min-block-size:44px">{ic("team")}<span>{t}</span><span class="count">{c if c else "No members"}</span></a>' for t, c, on in teams)
    mem = [("SK", "Lead"), ("LR", "Member"), ("ZM", "Member"), ("AH", "Member")]
    ml = "".join(f'<div class="lr">{av(i, True)}<span class="grow"><b>{PEOPLE[i][0]}</b><small>@{PEOPLE[i][1]}</small></span>'
                 f'<span class="select">{r}{ic("chevron-down")}</span><span class="icon-btn" title="Remove from Design">{ic("person-remove")}</span></div>' for i, r in mem)
    body = (f'<div class="app">{sidebar(None, "teams")}<main class="main">{topbar(["Chartaab", "Teams"], search=False)}'
            f'<div class="ph"><div><h1 style="margin-top:0">Teams</h1><p class="desc" style="margin:0">Groups of workspace members. A team doesn\'t give access to projects; project access does.</p></div>'
            f'<div class="actions" style="padding:0"><span class="btn primary">{ic("plus")}New team</span></div></div>'
            f'<div style="display:grid;grid-template-columns:300px minmax(0,1fr);gap:24px;padding:0 24px 24px;min-height:0">'
            f'<div style="display:grid;align-content:start;gap:2px">{tl}</div>'
            f'<section style="border:1px solid var(--cw-border);border-radius:var(--radius-large);padding:20px 24px;display:grid;gap:16px;align-content:start">'
            f'<div style="display:flex;align-items:center;gap:12px"><h2 style="font-size:var(--size-title-3);flex:1">Design</h2><span class="btn secondary sm">{ic("edit")}Rename</span><span class="icon-btn">{ic("more")}</span></div>'
            f'<div class="field"><label>Add a workspace member</label><div style="display:flex;gap:8px"><span class="input ph" style="flex:1">{ic("search")}Name or username</span>'
            f'<span class="select" style="min-block-size:40px">Member{ic("chevron-down")}</span><span class="btn primary" style="min-block-size:40px">Add</span></div>'
            f'<span class="hint">Making someone Lead makes the current lead a member.</span></div>'
            f'<div><p class="section-title">4 members</p><div class="list-rows">{ml}</div></div></section></div></main></div>')
    return browser("teams", body, title="Teams", url="work.chartaab.ir/teams",
                   overlay=toast("added to Design as a member.", "Zahra Moradi", "Undo"))


def mcp_page():
    groups = [("Read", [("Read project details", True), ("Read board columns", True), ("Search, list and read issues", True), ("Read project members", False)]),
              ("Change", [("Create issues", True), ("Edit issue fields", True), ("Move issues between columns", True), ("Add and rename board columns", None)])]
    g = ""
    for name, items in groups:
        rows = ""
        for label, on in items:
            if on is None:
                rows += f'<div class="check" style="opacity:.6"><span class="box"></span><span>{label}<br><small class="muted">Needs the Administrator role on this project</small></span></div>'
            else:
                rows += f'<div class="check"><span class="box{" on" if on else ""}">{ic("check") if on else ""}</span><span>{label}</span></div>'
        g += f'<div style="display:grid;gap:10px"><p class="section-title">{name}</p>{rows}</div>'
    active = [("Claude on Nima's laptop", "Customer portal", "Expires in 6 days", "Read and change issues"),
              ("Release notes bot", "Payroll 1405", "Expires tomorrow", "Read only")]
    al = "".join(f'<div class="lr">{ic("connection", "i i20")}<span class="grow"><b>{a}</b><small>{p}, {e}. {perm}.</small></span><span class="btn danger-quiet sm">Revoke</span></div>' for a, p, e, perm in active)
    body = (f'<div class="app">{sidebar(None)}<main class="main" style="overflow:hidden">{topbar(["Your account", "MCP connections"], search=False)}'
            f'<div style="display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:28px;padding:24px;min-height:0">'
            f'<section style="display:grid;gap:18px;align-content:start"><div><h1 style="font-size:var(--size-title-2)">MCP connections</h1>'
            f'<p class="muted" style="margin:6px 0 0">Let a model client read or change one project, with only the actions you choose. Revoke a connection here at any time.</p></div>'
            f'<div style="border:1px solid var(--cw-border);border-radius:var(--radius-large);padding:20px;display:grid;gap:16px">'
            f'<div style="display:flex;align-items:center;gap:10px">{ic("status-done", "i i20")}<h2 style="font-size:var(--size-title-4);flex:1">Connection created</h2></div>'
            f'<div class="note warn"><span>{ic("warning")}</span><p>Copy the token into your client now. <b>It is shown only once</b>; if you lose it, create a new connection.</p></div>'
            f'<div class="field"><span class="lab">Server address</span><div class="secret"><code>https://work.chartaab.ir/api/v1/mcp</code><span class="btn secondary sm">{ic("copy")}Copy</span></div></div>'
            f'<div class="field"><span class="lab">Connection token</span><div class="secret"><code>cwc_live_7Hq2mV9xLpR4tNbK8sWd3YfZ1aJcE6uG</code><span class="copied">{ic("check")}Copied</span></div></div>'
            f'<div class="check"><span class="box on">{ic("check")}</span><span>I\'ve saved the token in my client</span></div>'
            f'<div style="display:flex;justify-content:flex-end"><span class="btn primary">Done</span></div></div></section>'
            f'<section style="display:grid;gap:18px;align-content:start"><div style="border:1px solid var(--cw-border);border-radius:var(--radius-large);padding:20px;display:grid;gap:14px">'
            f'<h2 style="font-size:var(--size-title-4)">What it can do in Customer portal</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">{g}</div>'
            f'<p class="muted" style="margin:0;font-size:var(--size-caption)">A connection can never do more than you can. If your role changes, it changes too.</p></div>'
            f'<div><p class="section-title">Active connections</p><div class="list-rows">{al}</div></div></section></div></main></div>')
    return browser("mcp", body, title="MCP connections", url="work.chartaab.ir/account/mcp")


def signin(step="password", theme="light"):
    panel = (f'<div style="position:relative;background:#121316;overflow:hidden"><img src="../../art/sign-in-panel.svg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">'
             f'<div style="position:absolute;left:64px;right:64px;top:110px;color:#F1F1F3"><h2 style="font-size:44px;line-height:1.12;letter-spacing:-.02em">Every issue,<br>from To do to Done.</h2>'
             f'<p style="color:#A4A6AD;font-size:17px;margin:16px 0 0;max-width:30ch">A workspace for your team\'s projects, on a server you run.</p></div></div>')
    if step == "password":
        form = (f'<h1 style="font-size:var(--size-title-2)">Sign in to CharWeave</h1><p class="muted" style="margin:6px 0 0">Use the account your administrator gave you.</p>'
                f'<div style="display:grid;gap:16px;margin-top:28px"><div class="field"><label>Username</label><span class="input">nima</span></div>'
                f'<div class="field"><label>Password</label><span class="input focus">••••••••••••••<span class="end" title="Show password">{ic("eye")}</span></span></div>'
                f'<span class="btn primary" style="min-block-size:44px;margin-top:6px">Sign in</span>'
                f'<p class="muted" style="margin:0;font-size:var(--size-caption)">Forgot your password? Ask your administrator to reset it.</p></div>')
    else:
        otp = "".join(f'<span class="{"focus" if i == 3 else ""}">{"483"[i] if i < 3 else ""}</span>' for i in range(6))
        form = (f'<span class="btn ghost" style="justify-self:start;padding-inline:0">{ic("arrow-left")}Back</span>'
                f'<h1 style="font-size:var(--size-title-2);margin-top:12px">Enter your code</h1><p class="muted" style="margin:6px 0 0">Open your authenticator app and type the six-digit code for CharWeave.</p>'
                f'<div style="display:grid;gap:18px;margin-top:28px"><div class="otp" aria-label="Six-digit code">{otp}</div>'
                f'<span class="btn primary" style="min-block-size:44px">Continue</span>'
                f'<span class="btn ghost" style="justify-self:start;padding-inline:0">{ic("key")}Use a recovery code instead</span></div>')
    body = (f'<div style="display:grid;grid-template-columns:minmax(0,1fr) 720px;background:var(--cw-canvas)">'
            f'<div style="display:grid;align-content:center;justify-items:start;padding:0 120px"><div style="width:400px;display:grid">'
            f'<a class="brand" style="padding:0 0 48px">{sym(32)}{word()}</a>{form}'
            f'<p class="muted" style="margin:64px 0 0;font-size:var(--size-caption);display:flex;align-items:center;gap:8px">CharWeave, a Chartaab product</p></div></div>{panel}</div>')
    return browser("sign-in" if step == "password" else "sign-in-code", body, theme, "Sign in", "work.chartaab.ir/sign-in")


def qr_svg():
    q = segno.make("otpauth://totp/CharWeave:nima?secret=JBSWY3DPEHPK3PXP&issuer=CharWeave", error="m")
    return q.svg_inline(scale=5, border=2, dark="#16171B", light="#FFFFFF")


def mfa_setup():
    otp = "".join(f'<span class="{"focus" if i == 0 else ""}"></span>' for i in range(6))
    dlg = (f'<div class="scrim"></div><div class="dialog wide" role="dialog" aria-label="Turn on two-factor sign-in">'
           f'<div class="d-head"><div style="flex:1"><h2>Turn on two-factor sign-in</h2><p>After this, signing in asks for a code from your phone as well as your password.</p></div><span class="icon-btn">{ic("close")}</span></div>'
           f'<div class="d-body"><div style="display:grid;grid-template-columns:auto minmax(0,1fr);gap:24px;align-items:start">'
           f'<div style="padding:10px;border:1px solid var(--cw-border);border-radius:12px;background:#fff">{qr_svg()}</div>'
           f'<div style="display:grid;gap:12px"><p style="margin:0"><b>Scan this code</b> with an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.</p>'
           f'<p class="muted" style="margin:0;font-size:var(--size-caption)">Can\'t scan? Add an account by hand with this key:</p>'
           f'<div class="secret"><code>JBSW Y3DP EHPK 3PXP</code><span class="btn secondary sm">{ic("copy")}Copy</span></div></div></div>'
           f'<div class="field"><label>Then type the six-digit code it shows</label><div class="otp">{otp}</div></div></div>'
           f'<div class="d-foot"><span class="btn secondary">Cancel</span><span class="btn primary">Verify and turn on</span></div></div>')
    return browser("two-factor-setup", project_page(), title="Customer portal", overlay=dlg)


def recovery():
    codes = ["8K2F-QW7D", "M4TX-9RPL", "C7VN-2HJE", "Q9WB-6ZKA", "T3YD-8NFU", "L5PS-4CGM", "H8RE-1XQV", "W2JK-7DTB", "N6AZ-3LYP", "F4GU-5MSC"]
    grid = "".join(f'<code style="font:500 15px var(--cw-font-mono);padding:8px 10px;border-radius:6px;background:var(--cw-surface-raised)">{c}</code>' for c in codes)
    dlg = (f'<div class="scrim"></div><div class="dialog wide" role="dialog" aria-label="Save your recovery codes">'
           f'<div class="d-head"><div style="flex:1"><h2>Save your recovery codes</h2><p>If you lose your phone, each of these codes signs you in once. This is the only time they are shown.</p></div></div>'
           f'<div class="d-body"><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">{grid}</div>'
           f'<div style="display:flex;gap:8px"><span class="btn secondary">{ic("copy")}Copy codes</span><span class="btn secondary">{ic("download")}Download as text</span></div>'
           f'<div class="check"><span class="box on">{ic("check")}</span><span>I\'ve saved these codes somewhere safe, away from my phone</span></div></div>'
           f'<div class="d-foot"><span class="btn primary">Continue</span></div></div>')
    return browser("recovery-codes", project_page(), title="Customer portal", overlay=dlg)


ACCOUNTS = [("NA", "Installation administrator", "active", "Set"), ("SK", "Member", "active", "Set"), ("LR", "Member", "active", "Set"),
            ("MS", "Member", "active", "Set"), ("AH", "Member", "awaiting", "Temporary"), ("ZM", "Member", "deactivated", "Set")]
ASTATE = {"active": ('<span class="pill done">' + "{}" + "Active</span>", "status-done"), "awaiting": ('<span class="pill review">{}Awaiting activation</span>', "clock"),
          "deactivated": ('<span class="pill todo">{}Deactivated</span>', "minus")}


def admin_header(tab):
    return (f'<div class="ph" style="padding-bottom:12px"><div><h1 style="margin-top:0">Administration</h1><p class="desc" style="margin:0">Accounts on this installation, and a record of every change to them.</p></div>'
            f'<div class="actions" style="padding:0">{"<span class=" + chr(34) + "btn primary" + chr(34) + ">" + ic("person-add") + "New account</span>" if tab == "accounts" else ""}</div></div>'
            f'<nav class="tabs"><span class="tab{" on" if tab == "accounts" else ""}">{ic("members")}Accounts</span><span class="tab{" on" if tab == "audit" else ""}">{ic("activity")}Audit log</span></nav>')


def admin_accounts():
    tr = ""
    for i, role, st, pw in ACCOUNTS:
        tpl, icon = ASTATE[st]
        tr += (f'<tr{" style=" + chr(34) + "background:var(--color-selected)" + chr(34) if i == "AH" else ""}><td><span class="who">{av(i, True)}<span style="display:grid;line-height:1.3"><b style="font-weight:600">{PEOPLE[i][0]}</b>'
               f'<small class="muted">{PEOPLE[i][1]}@chartaab.ir</small></span></span></td><td class="mono" style="font-size:var(--size-caption)">@{PEOPLE[i][1]}</td><td>{role}</td><td>{tpl.format(ic(icon))}</td><td class="muted">{pw}</td></tr>')
    table = (f'<div class="toolbar"><span class="input ph" style="width:320px;min-block-size:36px">{ic("search")}Name, username or email</span><span class="select">All statuses{ic("chevron-down")}</span></div>'
             f'<div style="padding:0 24px"><table class="table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Password</th></tr></thead><tbody>{tr}</tbody></table></div>')
    drw = (f'<div class="scrim" style="background:color-mix(in srgb,var(--palette-night-ground) 25%,transparent)"></div><aside class="drawer" role="dialog" aria-label="Arash Hosseini">'
           f'<div class="d-head" style="align-items:center"><h2 style="font-size:var(--size-title-4)">Account</h2><span class="icon-btn">{ic("close")}</span></div>'
           f'<div style="padding:0 24px 24px;display:grid;gap:20px">'
           f'<div style="display:flex;gap:14px;align-items:center">{av("AH", True)}<div style="display:grid;line-height:1.35"><b style="font-size:17px">Arash Hosseini</b><span class="muted">@arash, arash@chartaab.ir</span></div></div>'
           f'<div class="note warn"><span>{ic("clock")}</span><p><b>Awaiting activation.</b> Arash can\'t sign in yet. His temporary password expires in 18 hours.</p></div>'
           f'<div style="display:flex;gap:8px;flex-wrap:wrap"><span class="btn primary">{ic("check")}Activate account</span><span class="btn secondary">{ic("edit")}Edit details</span><span class="btn secondary">{ic("key")}Reset password</span></div>'
           f'<div><p class="section-title">Access</p><div class="list-rows"><div class="lr">{ic("workspace")}<span class="grow"><b>Chartaab</b><small>Workspace, member</small></span></div>'
           f'<div class="lr">{ic("project")}<span class="grow"><b>Customer portal</b><small>Project CP, viewer</small></span></div></div></div>'
           f'<div><p class="section-title" style="margin-bottom:10px">Danger zone</p><div class="danger-zone">'
           f'<div class="dz-row"><div><b>Sign out everywhere</b><span>Ends every session on every device.</span></div><span class="btn danger-quiet sm">Sign out</span></div>'
           f'<div class="dz-row"><div><b>Archive account</b><span>Closes it for good. History and username are kept.</span></div><span class="btn danger-quiet sm">Archive</span></div></div></div></div></aside>')
    body = f'<div class="app">{sidebar(None, "admin")}<main class="main">{topbar(["Chartaab", "Administration"], search=False)}{admin_header("accounts")}{table}</main></div>'
    return browser("admin-accounts", body, title="Administration", url="work.chartaab.ir/admin", overlay=drw)


def audit_page():
    ev = [("SK", "added a column, <b>Review</b>, to Customer portal", "Web app", "12 minutes ago"),
          ("NA", "gave <b>Mahdi Salehi</b> Contributor access to Customer portal", "Web app", "1 hour ago"),
          ("NA", "created a connection, <b>Claude on Nima's laptop</b>, for Customer portal", "Web app", "3 hours ago"),
          ("AH", "account created by <b>Nima Ahmadi</b>, awaiting activation", "Web app", "Yesterday at 17:42"),
          (None, "reset the password for <b>Zahra Moradi</b>. Reason: lost authenticator", "Command line", "Yesterday at 09:10"),
          ("ZM", "account deactivated by <b>Nima Ahmadi</b>. Reason: left the company", "Web app", "26 Nov at 15:03"),
          ("MS", "moved CP-12 to Done", "MCP", "26 Nov at 11:28")]
    tr = ""
    for i, (who, what, src, when) in enumerate(ev):
        actor = f'<span class="who">{av(who)}<b style="font-weight:600">{PEOPLE[who][0]}</b></span>' if who else f'<span class="who">{ic("terminal", "i i20")}<b style="font-weight:600">Server operator</b></span>'
        tr += f'<tr><td style="width:220px">{actor}</td><td>{what}</td><td><span class="pill todo">{ic({"Web app": "workspace", "MCP": "connection", "Command line": "terminal"}[src])}{src}</span></td><td class="muted" style="white-space:nowrap;position:relative">{when}</td></tr>'
    tip = '<div class="tooltip" style="left:1180px;top:404px">27 Nov 2026, 17:42 (Asia/Tehran)</div>'
    table = (f'<div class="toolbar"><span class="select">{ic("person")}Anyone{ic("chevron-down")}</span><span class="select">{ic("activity")}All events{ic("chevron-down")}</span>'
             f'<span class="select">{ic("workspace")}All sources{ic("chevron-down")}</span><span class="select">{ic("calendar")}Last 30 days{ic("chevron-down")}</span><span class="grow"></span>'
             f'<span class="btn ghost">{ic("download")}Export CSV</span></div>'
             f'<div style="padding:0 24px"><table class="table"><thead><tr><th>Who</th><th>What happened</th><th>From</th><th>When</th></tr></thead><tbody>{tr}</tbody></table>'
             f'<div style="display:flex;align-items:center;gap:12px;margin-top:14px" class="muted"><span style="flex:1;font-size:var(--size-caption)">Showing 1 to 7 of 214 events</span>'
             f'<span class="btn secondary sm">{ic("chevron-left")}Newer</span><span class="btn secondary sm">Older{ic("chevron-right")}</span></div></div>')
    body = f'<div class="app">{sidebar(None, "admin")}<main class="main">{topbar(["Chartaab", "Administration"], search=False)}{admin_header("audit")}{table}</main></div>'
    return browser("audit-log", body, title="Audit log", url="work.chartaab.ir/admin/audit", overlay=tip)


CARD_OUTLINE = ('<svg class="card-outline" viewBox="0 0 72 72" aria-hidden="true"><path d="M8 3H52L69 20V64Q69 69 64 69H8Q3 69 3 64V8Q3 3 8 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4"/>'
                '<path d="M20 30H52M20 40H52M20 50H40" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".6"/></svg>')


def empty_project():
    cols = ""
    for kind, name in (("todo", "To do"), ("progress", "In progress"), ("done", "Done")):
        cols += f'<section class="col {kind}" style="min-height:140px"><div class="col-head">{ic(STAT[kind][0])}<b>{name}</b><span class="n">0</span></div><span class="add-card">{ic("plus")}New issue</span></section>'
    empty = (f'<div class="empty">{CARD_OUTLINE}<h3>No issues in Payroll 1405 yet</h3><p>An issue is one piece of work: a task, a bug or a story. Create the first one, or add the stages your team uses, such as Planning or Review.</p>'
             f'<div style="display:flex;gap:8px"><span class="btn primary">{ic("plus")}New issue</span><span class="btn secondary">{ic("column-add")}Add a column</span></div></div>')
    body = (f'<div class="app">{sidebar("PY")}<main class="main">{topbar(["Chartaab", "Payroll 1405"])}'
            f'<div class="ph"><div><div class="meta"><span class="kchip">PY</span>{ic("lock")}<span>Only people with access can see this project</span></div><h1>Payroll 1405</h1>'
            f'<p class="desc">Salaries, insurance and tax for the year 1405.</p></div><div class="actions"><span class="btn secondary">{ic("access")}Access</span></div></div>'
            f'{tabs("board", tools=False)}{empty}<div class="board" style="flex:none">{cols}</div></main></div>')
    return browser("empty-project", body, title="Payroll 1405", url="work.chartaab.ir/payroll-1405")


def setup_page():
    body = (f'<div style="display:grid;place-items:center;background:var(--cw-surface-raised)"><div style="width:560px;display:grid;gap:22px;background:var(--cw-surface);border:1px solid var(--cw-border);border-radius:var(--radius-large);padding:36px 40px">'
            f'<a class="brand" style="padding:0">{sym(32)}{word()}</a><div><h1 style="font-size:var(--size-title-2)">Create the first administrator</h1>'
            f'<p class="muted" style="margin:8px 0 0">CharWeave is running. On the server, in the CharWeave folder, run this and choose a password when it asks:</p></div>'
            f'<div class="secret" style="align-items:flex-start"><code style="font-size:13px;line-height:1.6">docker compose exec api charweave admin create --username admin --email you@example.org</code><span class="btn secondary sm">{ic("copy")}Copy</span></div>'
            f'<div class="note"><span>{ic("clock")}</span><p>This page checks every 5 seconds and moves on to sign-in by itself once the account exists.</p></div>'
            f'<div style="display:flex;align-items:center;gap:12px"><span class="search on" style="width:auto;border:0;box-shadow:none;background:none;padding:0"><span class="spin"></span></span><span class="muted">Waiting for the first account</span>'
            f'<span style="flex:1"></span><span class="btn secondary">Check now</span></div></div></div>')
    return browser("first-run-setup", body, title="Set up", url="work.chartaab.ir/setup")


def mobile():
    tabs_ = "".join(f'<span class="{"on" if k == "progress" else ""}">{STAT[k][1]} <span class="muted">{len(c)}</span></span>' for k, _, c in COLS)
    cards = "".join(card(c, landed=(c[0] == "CP-19")) for c in COLS[1][2])
    a = (f'<div style="display:flex;flex-direction:column;min-height:0;background:var(--cw-canvas)">'
         f'<header style="display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--cw-border)"><span class="icon-btn">{ic("menu", "i i20")}</span>'
         f'<b style="flex:1;font-size:16px">Customer portal</b><span class="icon-btn">{ic("search", "i i20")}</span></header>'
         f'<div style="padding:14px 16px 8px">{weave()}</div>'
         f'<div class="seg" style="margin:0 16px;display:flex;overflow:hidden">{tabs_.replace("<span class=" + chr(34) + "on" + chr(34), "<span class=" + chr(34) + "on" + chr(34))}</div>'
         f'<div class="col progress" style="background:none;padding:12px 16px;gap:10px">{cards}</div>'
         f'<span class="btn primary" style="position:absolute;right:16px;bottom:96px;min-block-size:48px;border-radius:24px;padding:0 20px;box-shadow:var(--shadow-menu)">{ic("plus")}New issue</span>'
         f'<div class="toast" style="min-width:0;left:16px;right:16px;transform:none;bottom:20px">{ic("check")}<span class="grow"><span class="key">CP-19</span> moved to In progress</span><span class="act">Undo</span></div></div>')
    sheet_body = (f'<div style="display:flex;flex-direction:column;min-height:0;background:color-mix(in srgb,var(--palette-night-ground) 45%,var(--cw-canvas));position:relative">'
                  f'<div style="position:absolute;left:0;right:0;bottom:0;top:110px;background:var(--cw-surface);border-radius:20px 20px 0 0;padding:10px 20px 20px;display:grid;gap:16px;align-content:start">'
                  f'<span style="justify-self:center;width:40px;height:5px;border-radius:3px;background:var(--cw-border)"></span>'
                  f'<div style="display:flex;align-items:center;gap:8px">{ic("type-bug")}<span class="key">CP-17</span><span style="flex:1"></span><span class="icon-btn">{ic("close", "i i20")}</span></div>'
                  f'<h2 style="font-size:21px;line-height:1.25">Fix the mobile menu close button</h2>'
                  f'<span class="select" style="min-block-size:44px;justify-self:start">{ic("status-progress")}In progress{ic("chevron-down")}</span>'
                  f'<dl class="props" style="grid-template-columns:90px 1fr"><dt>Priority</dt><dd>{prio("urgent")}</dd><dt>Assignee</dt><dd>{av("NA")}Nima Ahmadi</dd><dt>Due</dt><dd>{due(("soon", "Tomorrow, 2 Dec"))}</dd></dl>'
                  f'<p style="margin:0;line-height:1.6">On phones the close button sits under the browser\'s toolbar, so the menu can\'t be closed.</p>'
                  f'<span class="btn secondary" style="min-block-size:44px">{ic("move")}Move to…</span></div></div>')
    html = f'<div style="display:flex;gap:48px">{phone(a)}{phone(sheet_body)}</div>'
    return dict(name="phone", theme="light", w=828, h=844, html=html)


SCREENS = [
    browser("board", project_page()),
    browser("board-dark", project_page(), "dark"),
    browser("board-move", project_page(landed="CP-12"), overlay=move_menu() + toast("moved to Done.", "CP-12")),
    list_page(),
    browser("issue", project_page(), overlay=drawer()),
    browser("new-issue", project_page(), overlay=new_issue()),
    browser("project-access", project_page(), overlay=access_dialog()),
    browser("remove-access", project_page(), overlay=remove_confirm()),
    teams_page(),
    mcp_page(),
    signin(),
    signin("code"),
    mfa_setup(),
    recovery(),
    admin_accounts(),
    audit_page(),
    empty_project(),
    setup_page(),
    mobile(),
]


def fonts_css(prefix="../../fonts-src/"):
    return (f"@font-face{{font-family:'IBM Plex Sans';src:url('{prefix}IBMPlexSans[wdth,wght].ttf') format('truetype');font-weight:100 700;font-stretch:85% 100%}}"
            f"@font-face{{font-family:'IBM Plex Mono';src:url('{prefix}IBMPlexMono-Regular.ttf') format('truetype');font-weight:400}}"
            f"@font-face{{font-family:'IBM Plex Mono';src:url('{prefix}IBMPlexMono-Medium.ttf') format('truetype');font-weight:500}}"
            f"@font-face{{font-family:'IBM Plex Mono';src:url('{prefix}IBMPlexMono-SemiBold.ttf') format('truetype');font-weight:600}}"
            f"@font-face{{font-family:Estedad;src:url('{prefix}Estedad[wght].ttf') format('truetype');font-weight:100 900}}")


def page_html(s):
    bg = "#121316" if s["theme"] == "dark" else "#E9EAED"
    return (f'<!doctype html><html data-theme="{s["theme"]}"><head><meta charset="utf-8"><title>{s["name"]}</title>'
            f'<link rel="stylesheet" href="../../tokens/chartaab.css"><link rel="stylesheet" href="../../ui/charweave.css">'
            f'<style>{fonts_css()}html,body{{margin:0;background:{bg}}}#frame{{padding:40px;display:inline-block}}</style></head>'
            f'<body>{sprite()}<div id="frame">{s["html"]}</div><script>document.fonts.ready.then(()=>document.body.dataset.ready=1)</script></body></html>')


def main():
    jobs = []
    for s in SCREENS:
        write(f"screens/html/{s['name']}.html", page_html(s))
        jobs.append(dict(html=f"screens/html/{s['name']}.html", png=f"screens/{s['name']}.png", sel="#frame", scale=1.5))
    write("build/jobs/screens.json", json.dumps(jobs, indent=0))
    print(len(SCREENS), "screens")


if __name__ == "__main__":
    main()
