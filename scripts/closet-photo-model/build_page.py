#!/usr/bin/env python3
"""
Refreshes playbook.html (the published Closet Photo Playbook) from results.json.

playbook.html is both the page and its own template: every number sits in a
<span data-k="KEY">, and every chart, table and phone mockup sits between
<!--gen:KEY--> and <!--/gen:KEY-->. Opening the file always shows real values;
running this script swaps in the latest ones.

  python3 scripts/closet-photo-model/model.py        # writes results.json
  python3 scripts/closet-photo-model/build_page.py   # refreshes playbook.html
"""

import html
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'results.json')))
S = R['scenarios']
OPTS = R['options']

GROUP = {'A': 'Ability', 'M': 'Motivation', 'T': 'Trigger'}
COLOR = {'Ability': 'var(--ability)', 'Motivation': 'var(--motivation)', 'Trigger': 'var(--trigger)'}
SHORT = {
    'A1': 'Faster add flow', 'A2': 'Rapid capture', 'A3': 'Batch import from Photos',
    'A4': 'Flat-lay, several pieces per photo', 'A5': 'Share to Ojo from shops', 'A6': 'Forward order emails',
    'A7': 'Barcode scan', 'M1': 'First outfit in onboarding', 'M2': 'Progress meter and milestones',
    'M3': 'Pro-week reward at 25 pieces', 'T1': 'Weather-gap photo prompts', 'T2': 'Wear-to-add mornings',
    'T3': 'Laundry-day sitting',
}
TINY = {
    'A1': 'Faster add flow', 'A2': 'Rapid capture', 'A3': 'Batch import', 'A4': 'Flat-lay (App Store build)',
    'A5': 'Share sheet (App Store build)', 'A6': 'Order emails', 'A7': 'Barcode scan', 'M1': 'Onboarding outfit',
    'M2': 'Progress meter', 'M3': 'Pro-week reward', 'T1': 'Weather-gap prompts', 'T2': 'Wear-to-add',
    'T3': 'Laundry day',
}
LEVER = {'Ability': 'Makes adding easier', 'Motivation': 'Makes it more rewarding', 'Trigger': 'Asks at the right time'}

def esc(s):
    return html.escape(str(s), quote=True)


def lift(code, metric='outfit_ready'):
    return S[code]['lift'][metric]


def level(name, metric):
    return S[name]['level'][metric]['median']


def pts(x, d=1):
    return f'{100 * x:+.{d}f}'


def pct(x, d=0):
    v = 100 * x
    if d == 0 and 0 < v < 1:
        return f'{v:.1f}%'
    return f'{v:.{d}f}%'


def days(code_or_name):
    v = OPTS[code_or_name]['days'] if code_or_name in OPTS else S[code_or_name]['build_days']
    return f'{v:g}'


# ─── charts ──────────────────────────────────────────────────────────────────

def chart_dots():
    codes = sorted(OPTS, key=lambda c: -lift(c)['median'])
    rowh, top, W = 36, 74, 1000
    H = top + rowh * len(codes) + 34
    p1, d1, t1 = (350, 640), (0, 18), [0, 5, 10, 15]
    p2, d2, t2 = (700, 990), (0, 3), [0, 1, 2, 3]

    def sx(v, p, d):
        v = max(d[0], min(d[1], v))
        return p[0] + (v - d[0]) / (d[1] - d[0]) * (p[1] - p[0])

    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-label="How much each of 13 ideas adds, most likely value and likely range across 300 assumption sets. The first outfit in onboarding adds the most sign-ups with a working closet; rapid capture adds the most pieces.">']
    lx = 0
    for g in ('Ability', 'Motivation', 'Trigger'):
        out.append(f'<circle cx="{lx + 6}" cy="14" r="5.5" fill="{COLOR[g]}"/><text x="{lx + 18}" y="18" class="c-lg">{LEVER[g]}</text>')
        lx += 200
    out.append(f'<text x="{W}" y="18" text-anchor="end" class="c-mu">dot = most likely · bar = likely range</text>')
    out.append(f'<text x="{p1[0]}" y="52" class="c-h">Closet makes an outfit</text>')
    out.append(f'<text x="{p1[0]}" y="66" class="c-mu">more sign-ups, in percentage points</text>')
    out.append(f'<text x="{p2[0]}" y="52" class="c-h">Pieces per sign-up</text>')
    out.append(f'<text x="{p2[0]}" y="66" class="c-mu">more pieces, by day 30</text>')
    y0, y1 = top - 2, top + rowh * len(codes)
    for t in t1:
        x = sx(t, p1, d1)
        out.append(f'<line x1="{x:.1f}" y1="{y0}" x2="{x:.1f}" y2="{y1}" class="{"c-axis" if t == 0 else "c-grid"}"/><text x="{x:.1f}" y="{y1 + 18}" text-anchor="middle" class="c-tick">{("+" if t else "") + str(t)}</text>')
    for t in t2:
        x = sx(t, p2, d2)
        out.append(f'<line x1="{x:.1f}" y1="{y0}" x2="{x:.1f}" y2="{y1}" class="{"c-axis" if t == 0 else "c-grid"}"/><text x="{x:.1f}" y="{y1 + 18}" text-anchor="middle" class="c-tick">{("+" if t else "") + str(t)}</text>')
    top3_a = set(sorted(OPTS, key=lambda c: -lift(c)['median'])[:3])
    top3_b = set(sorted(OPTS, key=lambda c: -lift(c, 'mean_pieces')['median'])[:3])
    for i, c in enumerate(codes):
        cy = top + i * rowh + rowh / 2
        col = COLOR[GROUP[c[0]]]
        o = OPTS[c]
        meta = f'{o["days"]:g} build days · ' + ('needs an App Store build' if o['store'] else 'ships over the air')
        out.append(f'<text x="0" y="{cy - 2:.1f}" class="c-lbl">{esc(SHORT[c])}</text>')
        out.append(f'<text x="0" y="{cy + 13:.1f}" class="c-mu">{meta}</text>')
        if i:
            out.append(f'<line x1="0" y1="{cy - rowh / 2:.1f}" x2="{W}" y2="{cy - rowh / 2:.1f}" class="c-row"/>')
        for metric, p, d, tops, unit in (('outfit_ready', p1, d1, top3_a, 'points of sign-ups'), ('mean_pieces', p2, d2, top3_b, 'pieces per sign-up')):
            L = lift(c, metric)
            k = 100 if metric == 'outfit_ready' else 1
            lo, md, hi = L['p10'] * k, L['median'] * k, L['p90'] * k
            xa, xm, xb = sx(lo, p, d), sx(md, p, d), sx(hi, p, d)
            tip = f'{SHORT[c]}: {md:+.1f} {unit} (likely {lo:+.1f} to {hi:+.1f})'
            out.append(f'<g class="mk" tabindex="0" role="img" aria-label="{esc(tip)}" data-tip="{esc(tip)}">'
                       f'<rect x="{min(xa, xb - 6):.1f}" y="{cy - 3:.1f}" width="{max(xb - xa, 6):.1f}" height="6" rx="3" fill="{col}" opacity=".38"/>'
                       f'<circle cx="{xm:.1f}" cy="{cy:.1f}" r="5.5" fill="{col}" stroke="var(--panel)" stroke-width="2"/>'
                       f'<rect x="{p[0] - 4}" y="{cy - rowh / 2 + 2:.1f}" width="{p[1] - p[0] + 8}" height="{rowh - 4}" fill="transparent"/></g>')
            if c in tops:
                out.append(f'<text x="{xb + 8:.1f}" y="{cy + 4:.1f}" class="c-val">{md:+.1f}</text>')
    out.append('</svg>')
    return '\n'.join(out)

def chart_scatter():
    W, H = 1000, 430
    x0, x1, y0, y1 = 72, 970, 24, 372
    dx, dy = (0, 16), (0, 15)

    def sx(v):
        return x0 + (v - dx[0]) / (dx[1] - dx[0]) * (x1 - x0)

    def sy(v):
        return y1 - (v - dy[0]) / (dy[1] - dy[0]) * (y1 - y0)

    place = {  # label offsets (dx, dy, anchor)
        'M1': (12, 4, 'start'), 'T1': (12, 4, 'start'), 'A2': (12, 4, 'start'), 'A4': (12, 4, 'start'),
        'A3': (10, -12, 'start'), 'T2': (0, 22, 'middle'), 'M2': (0, -13, 'middle'), 'A1': (-11, 17, 'end'),
        'A5': (12, 4, 'start'), 'A6': (-12, 4, 'end'), 'A7': (12, 4, 'start'), 'M3': (12, -2, 'start'),
        'T3': (12, -4, 'start'),
    }
    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-label="Build days against how many more sign-ups get a working closet, for each idea. The onboarding outfit and weather-gap prompts are cheap and strong; order emails, barcode scanning and the Pro-week reward add little.">']
    zx, zy = sx(4.6), sy(7.5)
    out.append(f'<rect x="{x0}" y="{y0}" width="{zx - x0:.1f}" height="{zy - y0:.1f}" rx="10" class="c-zone"/>')
    out.append(f'<text x="{x0 + 12}" y="{y0 + 20}" class="c-zl">Cheap and strong: build first</text>')
    for t in range(0, 17, 2):
        x = sx(t)
        out.append(f'<line x1="{x:.1f}" y1="{y0}" x2="{x:.1f}" y2="{y1}" class="{"c-axis" if t == 0 else "c-grid"}"/><text x="{x:.1f}" y="{y1 + 20}" text-anchor="middle" class="c-tick">{t}</text>')
    for t in range(0, 16, 5):
        y = sy(t)
        out.append(f'<line x1="{x0}" y1="{y:.1f}" x2="{x1}" y2="{y:.1f}" class="{"c-axis" if t == 0 else "c-grid"}"/><text x="{x0 - 10}" y="{y + 4:.1f}" text-anchor="end" class="c-tick">{("+" if t else "") + str(t)}</text>')
    out.append(f'<text x="{(x0 + x1) / 2:.0f}" y="{H - 6}" text-anchor="middle" class="c-mu">build days, one developer</text>')
    out.append(f'<text x="18" y="{(y0 + y1) / 2:.0f}" text-anchor="middle" class="c-mu" transform="rotate(-90 18 {(y0 + y1) / 2:.0f})">more sign-ups with a working closet, points</text>')
    for c, o in OPTS.items():
        L = lift(c)['median'] * 100
        x, y = sx(o['days']), sy(max(L, 0))
        col = COLOR[GROUP[c[0]]]
        ox, oy, anc = place[c]
        tip = f'{SHORT[c]}: {L:+.1f} points for {o["days"]:g} build days' + (', needs an App Store build' if o['store'] else '')
        mark = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="6.5" fill="var(--panel)" stroke="{col}" stroke-width="2.5"/>' if o['store']
                else f'<circle cx="{x:.1f}" cy="{y:.1f}" r="7" fill="{col}" stroke="var(--panel)" stroke-width="2"/>')
        out.append(f'<g class="mk" tabindex="0" role="img" aria-label="{esc(tip)}" data-tip="{esc(tip)}">{mark}<circle cx="{x:.1f}" cy="{y:.1f}" r="16" fill="transparent"/></g>')
        out.append(f'<text x="{x + ox:.1f}" y="{y + oy:.1f}" text-anchor="{anc}" class="c-lbl2">{esc(TINY[c])}</text>')
    out.append('</svg>')
    return '\n'.join(out)


def chart_steps():
    W, H = 1000, 360
    x0, x1, y0, y1 = 64, 960, 20, 300
    dx, dy = (0, 28), (0, 50)

    def sx(v):
        return x0 + (v - dx[0]) / (dx[1] - dx[0]) * (x1 - x0)

    def sy(v):
        return y1 - (v - dy[0]) / (dy[1] - dy[0]) * (y1 - y0)

    names = ['Today', 'Faster add flow', '+ Onboarding outfit', '+ Weather-gap prompts',
             '+ Rapid capture, batch import', '+ Progress meter', '+ Wear-to-add']
    pts_ = [('Today', 0.0, level('Today', 'outfit_ready'), level('Today', 'mean_pieces'))]
    for i in range(1, 7):
        n = f'step{i}'
        pts_.append((names[i], S[n]['build_days'], level(n, 'outfit_ready'), level(n, 'mean_pieces')))
    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-label="Sign-ups with a working closet as each step of the plan lands: from {pct(pts_[0][2])} today to {pct(pts_[3][2])} after 8.5 build days and {pct(pts_[-1][2])} after 27.">']
    for t in range(0, 51, 10):
        y = sy(t)
        out.append(f'<line x1="{x0}" y1="{y:.1f}" x2="{x1}" y2="{y:.1f}" class="{"c-axis" if t == 0 else "c-grid"}"/><text x="{x0 - 10}" y="{y + 4:.1f}" text-anchor="end" class="c-tick">{t}%</text>')
    for t in range(0, 29, 5):
        x = sx(t)
        out.append(f'<text x="{x:.1f}" y="{y1 + 20}" text-anchor="middle" class="c-tick">{t}</text>')
    out.append(f'<text x="{(x0 + x1) / 2:.0f}" y="{H - 8}" text-anchor="middle" class="c-mu">cumulative build days</text>')
    # quick-wins bracket
    qa, qb = sx(0), sx(8.5)
    out.append(f'<path d="M{qa:.1f} {y0 + 2} V{y0 - 4 + 10} H{qb:.1f} V{y0 + 2}" class="c-br"/><text x="{(qa + qb) / 2:.1f}" y="{y0 - 2 + 26}" text-anchor="middle" class="c-mu">quick wins, 8.5 days</text>')
    d = f'M{sx(0):.1f} {sy(pts_[0][2] * 100):.1f}'
    area = d
    for k in range(1, len(pts_)):
        xk = sx(pts_[k][1])
        d += f' H{xk:.1f} V{sy(pts_[k][2] * 100):.1f}'
    d += f' H{sx(28):.1f}'
    area = d + f' V{y1} H{sx(0):.1f} Z'
    out.append(f'<path d="{area}" fill="var(--ability)" opacity=".10"/>')
    out.append(f'<path d="{d}" fill="none" stroke="var(--ability)" stroke-width="2.5" stroke-linejoin="round"/>')
    lab = {0: (8, -12, 'start'), 1: (8, 18, 'start'), 2: (8, 20, 'start'), 3: (8, -12, 'start'),
           4: (-8, -12, 'end'), 5: (-8, -14, 'end'), 6: (-8, -14, 'end')}
    for k, (nm, dd, rd, pc) in enumerate(pts_):
        x, y = sx(dd), sy(rd * 100)
        ox, oy, anc = lab[k]
        tip = f'{nm}: {pct(rd)} of sign-ups have a working closet, {pc:.1f} pieces per sign-up, after {dd:g} build days'
        out.append(f'<g class="mk" tabindex="0" role="img" aria-label="{esc(tip)}" data-tip="{esc(tip)}"><circle cx="{x:.1f}" cy="{y:.1f}" r="5.5" fill="var(--ability)" stroke="var(--panel)" stroke-width="2"/><circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="transparent"/></g>')
        out.append(f'<text x="{x + ox:.1f}" y="{y + oy:.1f}" text-anchor="{anc}" class="c-lbl2">{esc(nm)} · {pct(rd)}</text>')
    out.append('</svg>')
    return '\n'.join(out)


def table_scenarios():
    rows = [('Today', 'Today'),
            ('Quick wins', 'Quick wins: faster add flow, onboarding outfit, weather-gap prompts'),
            ('Capture engine', 'Faster add flow, rapid capture and batch import'),
            ('Recommended stack', 'Full plan: all three steps'),
            ('Stack + Pro week', 'Full plan plus the Pro-week reward'),
            ('Everything', 'All 13 ideas')]
    out = ['<table class="tbl"><thead><tr><th scope="col">Scenario</th><th scope="col">Build days</th><th scope="col">Add any piece</th>'
           '<th scope="col">Closet makes an outfit</th><th scope="col">10+ pieces</th><th scope="col">20+ pieces</th>'
           '<th scope="col">Median pieces, people who add any</th><th scope="col">Hit the 40-piece cap</th><th scope="col">Pro buyers per 1,000 sign-ups</th></tr></thead><tbody>']
    for key, label in rows:
        L = S[key]['level']
        cls = ' class="hl"' if key == 'Recommended stack' else ''
        out.append(f'<tr{cls}><th scope="row">{esc(label)}</th><td>{S[key]["build_days"]:g}</td>'
                   f'<td>{pct(L["activated"]["median"])}</td><td>{pct(L["outfit_ready"]["median"])}</td>'
                   f'<td>{pct(L["p10"]["median"])}</td><td>{pct(L["p20"]["median"])}</td>'
                   f'<td>{L["median_active"]["median"]:.0f}</td><td>{pct(L["hit_cap"]["median"], 1)}</td>'
                   f'<td>{L["pro_per_1000"]["median"]:.1f}</td></tr>')
    out.append('</tbody></table>')
    return '\n'.join(out)

def table_ideas():
    out = ['<table class="tbl"><thead><tr><th scope="col">Idea</th><th scope="col">How it works</th><th scope="col">Build</th>'
           '<th scope="col">More sign-ups with a working closet, points (likely range)</th><th scope="col">More pieces per sign-up (likely range)</th>'
           '<th scope="col">More sign-ups who add any piece, points</th><th scope="col">Top three by total gain</th><th scope="col">Top three per build day</th></tr></thead><tbody>']
    for c in sorted(OPTS, key=lambda c: -lift(c)['median']):
        o = OPTS[c]
        a, b = lift(c), lift(c, 'mean_pieces')
        out.append(f'<tr><th scope="row">{esc(SHORT[c])}</th><td>{LEVER[GROUP[c[0]]]}</td>'
                   f'<td>{o["days"]:g} days{", App Store build" if o["store"] else ""}</td>'
                   f'<td>{pts(a["median"])} ({pts(a["p10"])} to {pts(a["p90"])})</td>'
                   f'<td>{b["median"]:+.2f} ({b["p10"]:+.2f} to {b["p90"]:+.2f})</td>'
                   f'<td>{pts(lift(c, "activated")["median"])}</td>'
                   f'<td>{100 * R["ranking"]["lift"][c]["top3"]:.0f}% of runs</td><td>{100 * R["ranking"]["per_day"][c]["top3"]:.0f}% of runs</td></tr>')
    out.append('</tbody></table>')
    return '\n'.join(out)

ASSUME = {
    't_base': ('Seconds per piece today', 's'),
    'patience_med': ('Seconds people spend in one sitting', 's'),
    'p_never': ('Sign-ups who never add clothes', '%'),
    'base_start0': ('Of the rest, add a piece on sign-up day', '%'),
    'p_add': ('App opens that turn into adding pieces', '%'),
    'D1': ('Come back the next day', '%'),
    'D30': ('Come back on day 30', '%'),
    'ready_mult': ('Extra app opens once the closet makes an outfit', 'x'),
    'push_on': ('Notifications allowed', '%'),
    'p_buy': ('Buy Pro at the 40-piece cap', '%'),
    'p_has_photos': ('Already have photos of their clothes', '%'),
    'a1_t': ('Faster add flow: time per piece compared with today', 'x'),
    'a2_t': ('Rapid capture: seconds per piece', 's'),
    'm1_take': ('Onboarding outfit: share who do the step', '%'),
    'm2_add': ('Progress meter: extra adding sittings', 'x'),
    't1_ctr': ('Weather-gap push: share opened', '%'),
    't2_log': ('Wear-to-add: app opens that use the card', '%'),
}


def table_assumptions():
    def fmt(v, kind):
        return f'{v:g} s' if kind == 's' else f'{v:g}×' if kind == 'x' else f'{100 * v:g}%'

    out = ['<table class="tbl tbl-a"><thead><tr><th scope="col">Assumption</th><th scope="col">Value used</th><th scope="col">Basis</th></tr></thead><tbody>']
    for k, (label, kind) in ASSUME.items():
        p = R['params'][k]
        lo, md, hi = p['range']
        basis = re.sub(r'^[AMT]\d: ', '', p['source'])
        basis = basis[:1].upper() + basis[1:]
        out.append(f'<tr><th scope="row">{esc(label)}</th><td>likely {fmt(md, kind)}<br>range {fmt(lo, kind)} to {fmt(hi, kind)}</td><td>{esc(basis)}</td></tr>')
    out.append('</tbody></table>')
    return '\n'.join(out)

def sens_list():
    labels = {
        'p_never': 'Share of sign-ups who will never add clothes',
        'm1_take': 'How many take the onboarding outfit step',
        'D30': 'Day-30 return rate',
        't1_card': 'Taps on the in-app gap card',
        'a2_adopt': 'How many use rapid capture',
        't2_add': 'Unknown worn pieces snapped in the morning',
        'fatigue': 'How fast later sittings shrink',
        'base_start0': 'Share who add a piece on sign-up day',
        'p_buy': 'Buyers at the cap',
        'D1': 'Day-1 return rate',
    }
    items = sorted(R['sensitivity'].items(), key=lambda kv: -abs(kv[1]['stack_lift']))[:6]
    out = ['<ol class="sens">']
    for k, v in items:
        out.append(f'<li><span>{esc(labels.get(k, k))}</span><b>{v["stack_lift"]:+.2f}</b></li>')
    out.append('</ol>')
    return '\n'.join(out)


# ─── phone mockup parts ──────────────────────────────────────────────────────

SB = ('<span class="ico"><svg width="16" height="10" viewBox="0 0 16 10"><rect x="0" y="6" width="3" height="4" rx=".8" fill="currentColor"/>'
      '<rect x="4.3" y="4" width="3" height="6" rx=".8" fill="currentColor"/><rect x="8.6" y="2" width="3" height="8" rx=".8" fill="currentColor"/>'
      '<rect x="12.9" y="0" width="3" height="10" rx=".8" fill="currentColor"/></svg>'
      '<svg width="14" height="10" viewBox="0 0 14 10"><path d="M7 9.4 L9.3 6.9 A3.3 3.3 0 0 0 4.7 6.9 Z" fill="currentColor"/>'
      '<path d="M2.7 4.7 A6.1 6.1 0 0 1 11.3 4.7" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
      '<path d="M.8 2.5 A8.8 8.8 0 0 1 13.2 2.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
      '<svg width="24" height="11" viewBox="0 0 24 11"><rect x=".5" y=".5" width="20" height="10" rx="3" fill="none" stroke="currentColor" stroke-opacity=".5"/>'
      '<rect x="2" y="2" width="14" height="7" rx="1.6" fill="currentColor"/><rect x="21.5" y="3.6" width="1.6" height="3.8" rx=".8" fill="currentColor" fill-opacity=".5"/></svg></span>')


def status(time='9:41'):
    return f'<div class="island"></div><div class="sbar"><span>{time}</span>{SB}</div>'


ICON = {
    'home': '<path d="M3.5 10.5 L12 3.8 L20.5 10.5 V20 H14.5 V14.2 H9.5 V20 H3.5 Z"/>',
    'closet': '<path d="M10.2 5.6 a1.9 1.9 0 1 1 1.8 2.3 V9.2 L3.4 15.4 C2.8 15.9 3.1 16.9 3.9 16.9 H20.1 C20.9 16.9 21.2 15.9 20.6 15.4 L12 9.2"/>',
    'add': '<rect x="3" y="7" width="18" height="13" rx="3.2"/><path d="M8.6 7 L10 4.6 H14 L15.4 7"/><circle cx="12" cy="13.4" r="3.4"/>',
    'trip': '<path d="M11 3.5 H13 L13.8 9.6 L20.5 12.8 V14.6 L13.8 13 L13.3 17.6 L15.4 19.2 V20.6 L12 19.8 L8.6 20.6 V19.2 L10.7 17.6 L10.2 13 L3.5 14.6 V12.8 L10.2 9.6 Z"/>',
    'insights': '<path d="M5.5 19.5 V12 M12 19.5 V5 M18.5 19.5 V9" stroke-width="2.8"/>',
    'torch': '<path d="M8 3.5 H16 L15 9.5 H9 Z"/><path d="M9 9.5 V20.5 H15 V9.5"/><path d="M12 13 V15.5"/>',
}


def svgi(name, size=17, sw=1.8):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICON[name]}</svg>')


def tabbar(active):
    items = [('home', 'Home'), ('closet', 'Closet'), ('add', 'Add'), ('trip', 'TripFit'), ('insights', 'Insights')]
    cells = ''.join(f'<div class="tab{" on" if k == active else ""}">{svgi(k)}<span>{n}</span></div>' for k, n in items)
    return f'<div class="tabbar">{cells}</div>'


CHECK = '<svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 L10 17 L19 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6 L15 12 L9 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
CAM = svgi('add', 13, 2)


def g(sym, grad, w, h=None, cls='cut'):
    h = h or w
    return (f'<svg class="{cls}" width="{w}" height="{h}" aria-hidden="true">'
            f'<use href="#{sym}" fill="url(#{grad})" stroke="rgba(0,0,0,.14)" stroke-width=".25" color="rgba(0,0,0,.22)"/></svg>')


def ghost(sym, w, h=None):
    h = h or w
    return (f'<svg class="ghost" width="{w}" height="{h}" aria-hidden="true">'
            f'<use href="#{sym}" fill="none" stroke="rgba(255,255,255,.42)" stroke-width=".55" stroke-dasharray="1.3 1" color="rgba(255,255,255,.26)"/></svg>')


SPRITE = '''<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<linearGradient id="gw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBFBF8"/><stop offset="1" stop-color="#D8D5CB"/></linearGradient>
<linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5A7CA8"/><stop offset="1" stop-color="#2D4870"/></linearGradient>
<linearGradient id="gk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A4B52"/><stop offset="1" stop-color="#1F2024"/></linearGradient>
<linearGradient id="go" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#83935B"/><stop offset="1" stop-color="#55623A"/></linearGradient>
<linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BC8752"/><stop offset="1" stop-color="#7C532E"/></linearGradient>
<linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#CDA36F"/><stop offset="1" stop-color="#946C3D"/></linearGradient>
<linearGradient id="gy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7CB57"/><stop offset="1" stop-color="#D99C1C"/></linearGradient>
<linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B4BAC3"/><stop offset="1" stop-color="#7A818B"/></linearGradient>
<linearGradient id="gcr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EFE7D5"/><stop offset="1" stop-color="#C6BAA0"/></linearGradient>
<linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B5544A"/><stop offset="1" stop-color="#782C25"/></linearGradient>
<linearGradient id="gn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3E5580"/><stop offset="1" stop-color="#1D2B47"/></linearGradient>
<linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A9BCA5"/><stop offset="1" stop-color="#70846C"/></linearGradient>
<linearGradient id="gsn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DEDEDA"/></linearGradient>
<symbol id="tee" viewBox="2 3 20 18"><path d="M9 4 L4.5 6.5 L3 10 L6 11.5 L6.5 10.5 V20 H17.5 V10.5 L18 11.5 L21 10 L19.5 6.5 L15 4 C14 5.8 10 5.8 9 4 Z"/><path d="M9 4 C10 5.8 14 5.8 15 4" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="shirt" viewBox="2.5 3 20 18"><path d="M9 4 L5 6.2 L3.5 13 L6 13.5 V20 H18 V13.5 L20.5 13 L19 6.2 L15 4 L12 7.5 Z"/><path d="M12 7.5 V20 M9 4 L12 7.5 L15 4" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="jacket" viewBox="2.5 3 20 18"><path d="M9 4 L4.5 6.5 L3.5 13 L6 13.5 V20 H18 V13.5 L20.5 13 L19.5 6.5 L15 4 L12 9 Z"/><path d="M12 9 V20 M6.5 15.5 H9 M15 15.5 H17.5 M9 4 L12 9 L15 4" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="rain" viewBox="2.5 4.5 20 16.5"><path d="M8.5 5.5 L4.5 7.5 L3.5 13.5 L6 14 V20 H18 V14 L20.5 13.5 L19.5 7.5 L15.5 5.5 C14.5 9 9.5 9 8.5 5.5 Z"/><path d="M12 9 V20 M8.5 5.5 C9.5 9 14.5 9 15.5 5.5" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="sweater" viewBox="2 3.5 20 17"><path d="M9 4.5 L4.5 6.5 L3 12 L5.8 13 V19.5 H18.2 V13 L21 12 L19.5 6.5 L15 4.5 C14 6.6 10 6.6 9 4.5 Z"/><path d="M5.8 17.5 H18.2 M9 4.5 C10 6.6 14 6.6 15 4.5" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="hoodie" viewBox="2 4.5 20 16.5"><path d="M8.5 5.5 L4.5 7.5 L3 12.5 L6 13.5 V20 H18 V13.5 L21 12.5 L19.5 7.5 L15.5 5.5 C14.5 9 9.5 9 8.5 5.5 Z"/><path d="M8.5 15.5 H15.5 M10.5 8.5 V11 M13.5 8.5 V11 M8.5 5.5 C9.5 9 14.5 9 15.5 5.5" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="jeans" viewBox="3 3 18 19"><path d="M6 4 H18 L17 21 H13.6 L12 11 L10.4 21 H7 Z"/><path d="M6 7 H18 M8 9 L9.5 10.5 M16 9 L14.5 10.5" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="trousers" viewBox="3 3 18 19"><path d="M6.5 4 H17.5 L16.8 21 H13.4 L12 10.5 L10.6 21 H7.2 Z"/><path d="M6.6 6.8 H17.4" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="sneaker" viewBox="2 9 20 10"><path d="M3 17.5 V12.8 C3 12.2 3.5 11.8 4.3 11.8 H6.8 L9.8 14.2 H14.6 C18.2 14.2 21 15.2 21 17 V17.5 Z"/><path d="M3 15.8 H21 M6.8 11.8 L8.4 13.6 M8.6 12.4 L10.2 14.2" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="boot" viewBox="5 3 16 17.5"><path d="M6.5 4 H10.5 V13 C10.5 14.8 12.8 15.4 15.8 16 C18.4 16.5 20 16.9 20 18.4 V19.5 H6.5 Z"/><path d="M6.5 8 H10.5 M6.5 17 H20" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
<symbol id="coat" viewBox="3 2.5 18 19.5"><path d="M9 3.5 L5 6 L4 21 H20 L19 6 L15 3.5 L12 8.5 Z"/><path d="M12 8.5 V21 M6.5 13 H17.5" fill="none" stroke="currentColor" stroke-width=".45"/></symbol>
</defs></svg>'''


def phone(screen_cls, inner, label):
    return f'<figure class="ph"><div class="phone"><div class="screen {screen_cls}">{inner}<div class="homebar"></div></div></div><figcaption>{label}</figcaption></figure>'


def p_onboarding():
    return phone('navy', status() + f'''
<div class="body onb">
  <div class="dots" aria-hidden="true"><i class="done"></i><i class="done"></i><i class="on"></i><i></i><i></i><i></i></div>
  <div class="stepicon">{svgi('closet', 22, 1.6)}</div>
  <div class="h-s c">Start with today's outfit</div>
  <p class="m c">Add a top, a bottom and the shoes you'd wear. Tomorrow morning Ojo dresses you from your own closet.</p>
  <div class="slots">
    <div class="slot full">{g('tee', 'gw', 50)}<span>Top</span><b class="tick">{CHECK}</b></div>
    <div class="slot">{ghost('jeans', 44)}<span>Bottom</span></div>
    <div class="slot">{ghost('sneaker', 50, 30)}<span>Shoes</span></div>
  </div>
  <p class="m c sm">1 of 3 · about a minute</p>
  <div class="grow"></div>
  <div class="btn-white">Add a bottom</div>
  <div class="link c">Skip for now</div>
</div>''', 'Onboarding step 3, replacing "Name your first closet"')


def p_payoff():
    return phone('sky-night', status() + f'''
<div class="body">
  <div class="eyebrow-s">Your first outfit</div>
  <div class="h-s">Ready for tomorrow</div>
  <p class="m">Thursday · 9 am · 54°, clear</p>
  <div class="glass outfit">
    <div class="trio">{g('tee', 'gw', 62)}{g('jeans', 'gd', 62)}{g('sneaker', 'gsn', 64, 34)}</div>
    <p class="m sm c">White tee, blue jeans, white sneakers</p>
  </div>
  <div class="glass note">
    <b>After 6 pm it drops to 46°</b>
    <p class="m">Have a jacket? Add it and Ojo plans your evening too.</p>
    <div class="btn-hero">{CAM}<span>Add a jacket</span></div>
  </div>
  <div class="link c">Done for now</div>
</div>''', 'Last onboarding screen: the payoff, then the next piece')


def p_addsheet():
    return phone('navy', status() + f'''
<div class="body">
  <div class="sheethead"><span class="xbtn">×</span><span class="h-s xs">Add a piece</span><span class="count">3 added</span></div>
  <div class="stage photo">{g('tee', 'gw', 132)}<span class="stagetag">Photo as shot</span><span class="croppill">Crop</span></div>
  <div class="between"><span class="eyebrow-s">Ojo thinks</span><span class="link">Change</span></div>
  <div class="chips"><span class="chip">{CHECK}T-shirt</span><span class="chip"><i class="sw" style="background:#f2f2ee"></i>White</span><span class="chip">{CHECK}Cotton</span></div>
  <div class="glass rowlink"><div><b>More details</b><p class="m sm">Name, store, price, where it's worn</p></div>{CHEV}</div>
  <div class="grow"></div>
  <div class="btn-white">Save &amp; add another</div>
  <div class="btn-glass">Save and finish</div>
</div>''', 'Add sheet: crop only if you want it, one-tap accept, camera stays open')


def p_rapid():
    strip = ''.join(f'<span class="mini{" q" if q else ""}">{g(s, gr_, 30, 30 if s != "sneaker" else 18)}{"<i>?</i>" if q else ""}</span>'
                    for s, gr_, q in [('tee', 'gw', 0), ('jeans', 'gd', 0), ('sweater', 'gcr', 0), ('sneaker', 'gsn', 0), ('shirt', 'gr', 1), ('hoodie', 'gg', 0)])
    return phone('cam', status() + f'''
<div class="camtop"><span class="rbtn">×</span><span class="pill">Rapid · 6 added</span><span class="rbtn sm">1×</span></div>
<div class="frame"><i></i><i></i><i></i><i></i></div>
<div class="subject">{g('jacket', 'go', 150, 150)}</div>
<div class="found">{CHECK} Jacket · Olive</div>
<div class="hint">Lay it flat · shoot · next</div>
<div class="strip">{strip}</div>
<div class="cambar"><span class="rbtn photos">{svgi('closet', 15, 1.8)}</span><span class="shutter"></span><span class="btn-white xs">Review 6</span></div>
''', 'Rapid capture: shoot piece after piece, review once')


def p_review():
    good = [('jeans', 'gd', 'Jeans · Blue'), ('tee', 'gw', 'Tee · White'), ('sneaker', 'gsn', 'Sneakers · White'),
            ('sweater', 'gcr', 'Sweater · Cream'), ('coat', 'gc', 'Coat · Camel'), ('hoodie', 'gg', 'Hoodie · Grey')]
    cells = ''.join(f'<div class="cell">{g(s, gr_, 40, 40 if s != "sneaker" else 26)}<span>{lb}</span></div>' for s, gr_, lb in good)
    return phone('navy', status() + f'''
<div class="body">
  <div class="h-s">Review 11 pieces</div>
  <p class="m">Fix anything Ojo got wrong, then add them all.</p>
  <div class="sec"><i class="amber"></i>Check these 2</div>
  <div class="grid2">
    <div class="card warn">{g('shirt', 'gr', 34)}<div><b>Shirt or blouse?</b><p class="m sm">41% sure</p></div></div>
    <div class="card warn">{g('boot', 'gt', 34)}<div><b>Boots or shoes?</b><p class="m sm">48% sure</p></div></div>
  </div>
  <div class="sec">Looks right · 9</div>
  <div class="grid3">{cells}</div>
  <p class="m sm c">+3 more · 36 of 40 free pieces after this</p>
  <div class="grow"></div>
  <div class="btn-white">Add 11 pieces</div>
</div>''', 'One review for the whole batch, unsure pieces first')


def p_lock():
    return phone('lock', status('') + f'''
<div class="lockdate">Wednesday, December 3</div>
<div class="locktime">9:12</div>
<div class="notif">
  <div class="nhead"><span class="appicon"></span><b>Ojo</b><span class="m">now</span></div>
  <b>Rain tomorrow from 8 am</b>
  <p>Ojo hasn't seen a rain jacket in your closet. Have one? Snap it tonight and it's in tomorrow's outfit.</p>
</div>
<div class="lockbtns"><span class="rbtn">{svgi('torch', 15, 1.8)}</span><span class="rbtn">{svgi('add', 15, 1.8)}</span></div>
''', 'Evening push, at most twice a week')


def p_home_gap():
    hours = ''.join(f'<div><span>{t}</span><b>{v}°</b><i>{r}</i></div>' for t, v, r in
                    [('Now', 47, ''), ('9p', 46, ''), ('6a', 44, '40%'), ('8a', 45, '80%'), ('11a', 46, '90%')])
    return phone('sky-rain rainfx', status() + f'''
<div class="body">
  <div class="homehead"><span class="city">Brooklyn</span><span class="temp">47°</span><span class="cond">Rain tomorrow 8 am to 2 pm · H 49° L 41°</span></div>
  <div class="glass hours">{hours}</div>
  <div class="glass gap">
    <div class="eyebrow-s">Missing for tomorrow</div>
    <div class="h-s xs">A rain layer</div>
    <p class="m">Ojo hasn't seen a rain jacket in your closet. Have one?</p>
    <div class="btn-hero">{CAM}<span>Snap it · 10 sec</span></div>
    <div class="link c">I don't have one</div>
  </div>
  <div class="glass mini-outfit"><div class="trio sm">{g('sweater', 'gcr', 34)}{g('jeans', 'gd', 34)}{g('boot', 'gt', 34)}</div><p class="m sm">Tomorrow: add a rain layer to finish it</p></div>
</div>''' + tabbar('home'), 'Home: "Snap it" first, Shop only after "I don\'t have one"')


def p_progress():
    tiles = ''.join(f'<div class="tile">{g(s, gr_, 40, 40 if s != "sneaker" else 26)}</div>' for s, gr_ in
                    [('tee', 'gw'), ('jeans', 'gd'), ('shirt', 'gr'), ('sweater', 'gcr'), ('trousers', 'gs'), ('jacket', 'go')])
    return phone('navy', status() + f'''
<div class="body">
  <div class="between"><span class="h-s">My Closet</span><span class="m">14 pieces</span></div>
  <div class="glass prog">
    <div class="bigline"><span class="big">30</span><span class="m">outfits your closet can make</span></div>
    <div class="meter"><div class="fill" style="width:57%"></div><i style="left:20%"></i><i style="left:40%"></i><i style="left:60%"></i><i style="left:80%"></i></div>
    <div class="ticks"><span>3</span><span>8</span><span>15</span><span>25</span><span>40</span></div>
    <ul class="miles">
      <li class="done"><b>{CHECK}</b>First outfit</li>
      <li class="done"><b>{CHECK}</b>Layers for cold days</li>
      <li class="next"><b></b>Two weeks without a repeat · 1 to go</li>
      <li><b></b>Style DNA preview</li>
    </ul>
  </div>
  <div class="glass nextbest">{g('sneaker', 'gk', 40, 24)}<div><b>Shoes add the most</b><p class="m sm">A third pair: +15 outfits</p></div><span class="btn-white xs">Snap</span></div>
  <div class="tiles">{tiles}</div>
</div>''' + tabbar('closet'), 'Closet: outfits, not a count, and the next best piece')


def p_wear():
    pick = [('tee', 'gw', 'White tee'), ('jeans', 'gd', 'Blue jeans'), ('sneaker', 'gsn', 'White sneakers')]
    pieces = '<div class="pieces">' + ''.join(
        f'<div class="pc">{g(sym, gr, 44, 26 if sym == "sneaker" else 44)}<span>{name}</span></div>' for sym, gr, name in pick) + '</div>'
    home = phone('sky-morning', status() + f'''
<div class="body">
  <div class="homehead"><span class="city">Brooklyn</span><span class="temp">52°</span><span class="cond">Sunny · 61° by 2 pm</span></div>
  <div class="glass ocard"><div class="ohead"><span class="badge">My Closet</span><span class="score">84</span></div>
  {pieces}
  <div class="btn-white">Wore this today</div>
  <div class="underlink isnew">{CAM}<span>Wore something else</span></div></div>
</div>''' + tabbar('home'), 'Home\'s outfit card as it is today, plus one link (dashed outline = new)')
    picker = phone('navy', status() + f'''
<div class="body">
  <div class="sheethead"><span class="xbtn">×</span><span class="h-s xs">What did you wear?</span><span></span></div>
  <p class="m sm c">Ojo's pick is filled in. Tap a piece to change it.</p>
  <div class="slotrow"><span class="lab">Top</span>{g('tee', 'gw', 30)}<span class="nm">White tee</span>{CHEV}</div>
  <div class="slotrow"><span class="lab">Bottom</span>{g('jeans', 'gd', 30)}<span class="nm">Blue jeans</span>{CHEV}</div>
  <div class="slotrow"><span class="lab">Shoes</span>{g('sneaker', 'gsn', 34, 20)}<span class="nm">White sneakers</span>{CHEV}</div>
  <div class="slotrow"><span class="lab">Layer</span>{g('shirt', 'gn', 30)}<span class="nm">Navy overshirt<em>New · added to your closet</em></span>{CHEV}</div>
  <div class="snaprow">{CAM}<span>Snap a piece Ojo hasn't seen</span></div>
  <div class="link c">Pick one of Ojo's outfits instead</div>
  <div class="grow"></div>
  <p class="m sm c">15 of 40 free pieces</p>
  <div class="btn-white">Log this outfit</div>
</div>''', 'The picker it opens. It ends on the same "Logged for today" panel, replacing the day\'s entry')
    return home + picker


DIAGRAM = '''<svg class="diagram" viewBox="0 0 1000 300" role="img" aria-label="Today each piece is a seven-step round trip that ends back on the Closet tab, about 78 seconds a piece. Rapid capture keeps the camera open and reviews everything once, about 24 seconds a piece.">
<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#8C98B2" stroke="none"/></marker><marker id="ahs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#7DD3FC" stroke="none"/></marker></defs>
<text x="0" y="20" class="d-h">Today, every piece</text><text x="1000" y="20" text-anchor="end" class="d-m">about 78 s a piece in Ojo's dev data</text>
<g class="d-row">
<rect x="0" y="36" width="118" height="48" rx="10" class="bx"/><text x="59" y="56" text-anchor="middle">Tap +</text><text x="59" y="72" text-anchor="middle" class="d-s">on Closet</text>
<rect x="147" y="36" width="118" height="48" rx="10" class="bx"/><text x="206" y="56" text-anchor="middle">Alert</text><text x="206" y="72" text-anchor="middle" class="d-s">Use Photo?</text>
<rect x="294" y="36" width="118" height="48" rx="10" class="bx"/><text x="353" y="56" text-anchor="middle">Camera</text><text x="353" y="72" text-anchor="middle" class="d-s">shoot</text>
<rect x="441" y="36" width="118" height="48" rx="10" class="bx"/><text x="500" y="56" text-anchor="middle">Crop</text><text x="500" y="72" text-anchor="middle" class="d-s">drag, Use Photo</text>
<rect x="588" y="36" width="118" height="48" rx="10" class="bx"/><text x="647" y="56" text-anchor="middle">Form</text><text x="647" y="72" text-anchor="middle" class="d-s">11 fields</text>
<rect x="735" y="36" width="118" height="48" rx="10" class="bx"/><text x="794" y="56" text-anchor="middle">Save</text><text x="794" y="72" text-anchor="middle" class="d-s">upload waits</text>
<rect x="882" y="36" width="118" height="48" rx="10" class="bx"/><text x="941" y="56" text-anchor="middle">Closet tab</text><text x="941" y="72" text-anchor="middle" class="d-s">camera closed</text>
<line x1="118" y1="60" x2="145" y2="60" marker-end="url(#ah)"/><line x1="265" y1="60" x2="292" y2="60" marker-end="url(#ah)"/><line x1="412" y1="60" x2="439" y2="60" marker-end="url(#ah)"/>
<line x1="559" y1="60" x2="586" y2="60" marker-end="url(#ah)"/><line x1="706" y1="60" x2="733" y2="60" marker-end="url(#ah)"/><line x1="853" y1="60" x2="880" y2="60" marker-end="url(#ah)"/>
<path d="M941 84 V112 H59 V88" fill="none" marker-end="url(#ah)"/>
<text x="500" y="130" text-anchor="middle" class="d-m">the next piece starts over from the + button</text>
</g>
<text x="0" y="178" class="d-h new">Rapid capture</text><text x="1000" y="178" text-anchor="end" class="d-m">about 24 s a piece, modeled</text>
<g class="d-row new">
<rect x="0" y="206" width="170" height="48" rx="10" class="bx"/><text x="85" y="226" text-anchor="middle">Add</text><text x="85" y="242" text-anchor="middle" class="d-s">camera opens</text>
<rect x="270" y="206" width="170" height="48" rx="10" class="bx"/><text x="355" y="226" text-anchor="middle">Shoot</text><text x="355" y="242" text-anchor="middle" class="d-s">put it down, next</text>
<rect x="540" y="206" width="170" height="48" rx="10" class="bx"/><text x="625" y="226" text-anchor="middle">Review once</text><text x="625" y="242" text-anchor="middle" class="d-s">unsure pieces first</text>
<rect x="810" y="206" width="190" height="48" rx="10" class="bx"/><text x="905" y="226" text-anchor="middle">Add 11 pieces</text><text x="905" y="242" text-anchor="middle" class="d-s">uploads in the background</text>
<line x1="170" y1="230" x2="268" y2="230" marker-end="url(#ahs)"/><line x1="440" y1="230" x2="538" y2="230" marker-end="url(#ahs)"/><line x1="710" y1="230" x2="808" y2="230" marker-end="url(#ahs)"/>
<path d="M395 206 C395 176 315 176 315 202" fill="none" marker-end="url(#ahs)"/>
<text x="355" y="282" text-anchor="middle" class="d-m">labels run behind, with the classifier Ojo ships today</text>
</g>
</svg>'''


SOURCE = os.path.join(HERE, 'playbook.html')
BLOCKS = {'SPRITE', 'DIAGRAM', 'CHART_DOTS', 'CHART_SCATTER', 'CHART_STEPS', 'TABLE_SCEN', 'TABLE_IDEAS',
          'TABLE_ASSUME', 'SENS', 'P_ONB', 'P_PAY', 'P_ADD', 'P_RAPID', 'P_REVIEW', 'P_LOCK', 'P_HOME',
          'P_PROG', 'P_WEAR'}


def fill(page, vals):
    """Swap fresh values into every slot the page has; refuse if one has none."""
    slots = set(re.findall(r'<span data-k="([A-Z0-9_]+)">', page)) | set(re.findall(r'<!--gen:([A-Z0-9_]+)-->', page))
    missing = sorted(slots - set(vals))
    if missing:
        raise SystemExit(f'No value for {missing}')
    for key in slots:
        val = vals[key]
        if key in BLOCKS:
            pat = re.compile(r'(<!--gen:' + key + r'-->).*?(<!--/gen:' + key + r'-->)', re.S)
        else:
            pat = re.compile(r'(<span data-k="' + key + r'">).*?(</span>)', re.S)
        page = pat.sub(lambda m: m.group(1) + val + m.group(2), page)
    return page


def values():
    t, qw, st, sp, ev = 'Today', 'Quick wins', 'Recommended stack', 'Stack + Pro week', 'Everything'
    repl = {
        '@@SPRITE@@': SPRITE,
        '@@DIAGRAM@@': DIAGRAM,
        '@@CHART_DOTS@@': chart_dots(),
        '@@CHART_SCATTER@@': chart_scatter(),
        '@@CHART_STEPS@@': chart_steps(),
        '@@TABLE_SCEN@@': table_scenarios(),
        '@@TABLE_IDEAS@@': table_ideas(),
        '@@TABLE_ASSUME@@': table_assumptions(),
        '@@SENS@@': sens_list(),
        '@@P_ONB@@': p_onboarding(), '@@P_PAY@@': p_payoff(), '@@P_ADD@@': p_addsheet(),
        '@@P_RAPID@@': p_rapid(), '@@P_REVIEW@@': p_review(), '@@P_LOCK@@': p_lock(),
        '@@P_HOME@@': p_home_gap(), '@@P_PROG@@': p_progress(), '@@P_WEAR@@': p_wear(),
        '@@T_READY@@': pct(level(t, 'outfit_ready')), '@@QW_READY@@': pct(level(qw, 'outfit_ready')),
        '@@ST_READY@@': pct(level(st, 'outfit_ready')), '@@EV_READY@@': pct(level(ev, 'outfit_ready')),
        '@@T_ACT@@': pct(level(t, 'activated')), '@@QW_ACT@@': pct(level(qw, 'activated')), '@@ST_ACT@@': pct(level(st, 'activated')),
        '@@T_MED@@': f"{level(t, 'median_active'):.0f}", '@@QW_MED@@': f"{level(qw, 'median_active'):.0f}",
        '@@ST_MED@@': f"{level(st, 'median_active'):.0f}",
        '@@T_P20@@': pct(level(t, 'p20'), 1), '@@QW_P20@@': pct(level(qw, 'p20'), 1), '@@ST_P20@@': pct(level(st, 'p20')),
        '@@T_PIECES@@': f"{level(t, 'mean_pieces'):.1f}", '@@ST_PIECES@@': f"{level(st, 'mean_pieces'):.1f}",
        '@@ST_CAP@@': pct(level(st, 'hit_cap'), 1), '@@T_CAP@@': pct(level(t, 'hit_cap'), 2),
        '@@ST_PRO@@': f"{level(st, 'pro_per_1000'):.1f}", '@@SP_PRO@@': f"{level(sp, 'pro_per_1000'):.1f}",
        '@@EV_DAYS@@': f"{S[ev]['build_days']:g}", '@@EV_PIECES@@': f"{level(ev, 'mean_pieces'):.1f}",
        '@@DRAWS@@': str(R['draws']), '@@USERS@@': f"{R['users']:,}",
        '@@STACK_LIFT@@': pts(S[st]['lift']['outfit_ready']['median'], 0),
        '@@S4_MED@@': f"{level('step4', 'median_active'):.0f}",
        '@@RK_M1_DAY@@': f"{100 * R['ranking']['per_day']['M1']['first']:.0f}%",
        '@@RK_T1_DAY@@': f"{100 * R['ranking']['per_day']['T1']['top3']:.0f}%",
        '@@RK_A2_LIFT@@': f"{100 * R['ranking']['lift']['A2']['top3']:.0f}%",
    }
    for c in OPTS:
        a, b = lift(c), lift(c, 'mean_pieces')
        repl[f'@@L_{c}@@'] = pts(a['median'])
        repl[f'@@R_{c}@@'] = f"{100 * a['p10']:.1f} to {100 * a['p90']:.1f}"
        repl[f'@@PC_{c}@@'] = f"{b['median']:+.1f}"
        repl[f'@@ACT_{c}@@'] = pts(lift(c, 'activated')['median'], 0)
    return {k.strip('@'): v for k, v in repl.items()}


def main():
    page = fill(open(SOURCE).read(), values())
    with open(SOURCE, 'w') as f:
        f.write(page)
    print('Refreshed playbook.html', len(page) // 1024, 'KB')


if __name__ == '__main__':
    main()
