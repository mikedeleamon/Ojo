#!/usr/bin/env python3
"""
closet-photo-model: how much each way of getting people to photograph more
pieces could move Ojo's first 30 days after sign-up.

A Monte Carlo agent model, not a forecast. Every simulated person owns some
clothes, has some patience per sitting and some interest, opens the app on a
retention curve, and adds pieces in sittings whose size is patience divided by
seconds-per-piece. Each idea changes one of those levers (seconds per piece,
patience, how often a sitting starts, which pieces get added).

Absolute levels rest on the assumptions in PARAMS. What to trust is the
ranking and the relative lift, because every idea is compared with today's
flow under the same assumptions and the same simulated people, and the whole
thing is rerun over hundreds of assumption draws. Real numbers from
scripts/closet-funnel-stats.js tighten it (--stats).

Run:
  python3 scripts/closet-photo-model/model.py
  python3 scripts/closet-photo-model/model.py --stats stats.json --draws 400
"""

import argparse
import json
import math
import os

import numpy as np

DAYS = 30
FREE_CAP = 40
# Slot columns: top, mid layer, outer layer, bottom, footwear, accessory.
TOP, MID, OUTER, BOTTOM, FOOT, ACC = range(6)
# What people add when nothing steers them. Close to the first-five mix in the
# dev database (tops 32%, bottoms 26%, footwear 21%, sweaters/hoodies 16%,
# accessories 5%).
BASE_MIX = np.array([0.30, 0.12, 0.10, 0.24, 0.18, 0.06])

# (low, most likely, high) for a triangular draw, and where the number comes from.
PARAMS = {
    # ── today ───────────────────────────────────────────────────────────────
    't_base':        ((65, 85, 115),   'Seconds per piece in today\'s flow. Dev DB: median 78 s between pieces for an expert; Indyx estimates ~2 min per item.'),
    'patience_med':  ((140, 200, 300), 'Seconds a person will spend in one sitting. Set so the first sitting yields ~2 pieces, as in the dev DB.'),
    'p_never':       ((0.25, 0.35, 0.45), 'Sign-ups who will never add clothes whatever the app does (weather-only users, browsers). Persona panel: 28% weather-only or loyal to another app. Assumption.'),
    'base_start0':   ((0.25, 0.40, 0.60), 'Of the rest, share who add a piece on sign-up day. Onboarding names a closet but never asks for a piece. Assumption.'),
    'p_add':         ((0.03, 0.05, 0.08), 'Chance an app open turns into an adding sitting. Assumption.'),
    'D1':            ((0.22, 0.27, 0.32), 'Day-1 return. Adjust iOS benchmark ~27%.'),
    'D30':           ((0.05, 0.08, 0.11), 'Day-30 return. Adjust iOS benchmark ~8%.'),
    'ready_mult':    ((1.1, 1.4, 1.8),  'How much more often people open the app once their own closet can make an outfit. Assumption; check with the stats script section 9.'),
    'fatigue':       ((0.80, 0.88, 0.95), 'Each later sitting is this fraction of the one before. Assumption.'),
    'push_on':       ((0.40, 0.50, 0.60), 'Share with notifications allowed. Airship 2026 benchmarks: median iOS opt-in 48.85%.'),
    'p_buy':         ((0.04, 0.08, 0.15), 'Buys Pro when they hit the 40-piece cap wanting more. Assumption; persona panel was 1 buy + 2 maybe of 12.'),
    'p_has_photos':  ((0.20, 0.35, 0.50), 'Has usable clothing photos already (screenshots, product shots). Assumption.'),
    'photo_pool':    ((4, 8, 14),       'How many such photos. Assumption.'),
    # ── A1 faster single flow ───────────────────────────────────────────────
    'a1_t':          ((0.50, 0.60, 0.72), 'A1: seconds-per-piece multiplier (crop optional, one-tap accept, Save & add another). eBay cut listing steps 50% with AI prefill.'),
    # ── A2 rapid capture ────────────────────────────────────────────────────
    'a2_adopt':      ((0.45, 0.65, 0.85), 'A2: share of people who use rapid capture for their sittings.'),
    'a2_t':          ((16, 24, 34),     'A2: seconds per piece in rapid capture (pick up, shoot, next; review at the end).'),
    'a2_flow':       ((1.0, 1.1, 1.25), 'A2: patience boost from a running counter and no screen changes.'),
    # ── A3 batch import ─────────────────────────────────────────────────────
    'a3_discover':   ((0.35, 0.55, 0.75), 'A3: people with photos who find and use "Add several from Photos".'),
    'a3_empty':      ((0.04, 0.08, 0.14), 'A3: chance per open that an empty closet\'s batch card gets tried.'),
    # ── A4 flat-lay, several pieces per photo ───────────────────────────────
    'a4_adopt':      ((0.20, 0.35, 0.55), 'A4: share who lay pieces out and shoot several at once.'),
    'a4_t':          ((9, 13, 19),      'A4: seconds per piece when 4-6 pieces share one photo.'),
    'a4_fail':       ((0.10, 0.20, 0.35), 'A4: extra time from touching pieces that need a retake.'),
    # ── A5 share to Ojo from shops / screenshots ────────────────────────────
    'a5_adopt':      ((0.08, 0.18, 0.30), 'A5: share who use the share sheet into Ojo.'),
    'a5_avail':      ((0.10, 0.20, 0.35), 'A5: share of what they own still findable online.'),
    'a5_frac':       ((0.20, 0.35, 0.55), 'A5: share of those they bother to share in a month.'),
    # ── A6 forward receipts ─────────────────────────────────────────────────
    'a6_adopt':      ((0.06, 0.12, 0.22), 'A6: share who forward order emails.'),
    'a6_recency':    ((0.08, 0.15, 0.25), 'A6: share of online buys still in the inbox.'),
    'a6_complete':   ((0.30, 0.50, 0.70), 'A6: share of those emails they forward.'),
    # ── A7 barcode ──────────────────────────────────────────────────────────
    'a7_adopt':      ((0.08, 0.15, 0.25), 'A7: share who try scanning.'),
    'a7_cover':      ((0.005, 0.015, 0.03), 'A7: share of owned pieces still carrying a tag.'),
    # ── M1 first outfit in onboarding ───────────────────────────────────────
    'm1_take':       ((0.25, 0.40, 0.55), 'M1: share who do the guided "top, bottom, shoes" step instead of skipping. Assumption; they may not be near their clothes.'),
    # ── M2 progress and milestones ──────────────────────────────────────────
    'm2_pat':        ((1.05, 1.15, 1.30), 'M2: patience boost (endowed progress, goal gradient).'),
    'm2_add':        ((1.05, 1.20, 1.40), 'M2: more sittings start. Nunes & Dreze: 34% vs 19% completion with a head start.'),
    # ── M3 reward: a Pro week at 25 pieces ──────────────────────────────────
    'm3_g':          ((0.05, 0.20, 0.40), 'M3: pull of the 25-piece goal, growing as people near it (goal gradient).'),
    'm3_conv':       ((0.01, 0.03, 0.06), 'M3: Pro-week users who then pay.'),
    # ── T1 weather-gap photo prompts ────────────────────────────────────────
    't1_gapday':     ((0.30, 0.45, 0.60), 'T1: days a full closet without an outer layer still misses one (late autumn).'),
    't1_ctr':        ((0.05, 0.09, 0.14), 'T1: push opens. Airship 2026: personalized, behavior-based pushes lift direct opens ~37%. Assumption for the level.'),
    't1_act':        ((0.35, 0.50, 0.65), 'T1: opened pushes that end in a photo.'),
    't1_card':       ((0.05, 0.10, 0.18), 'T1: in-app gap card taps that end in a photo.'),
    # ── T2 wear-to-add morning loop ─────────────────────────────────────────
    't2_log':        ((0.20, 0.32, 0.45), 'T2: opens where people use "Wore something else" on the outfit card.'),
    't2_add':        ((0.40, 0.55, 0.70), 'T2: unknown worn pieces they snap on the spot.'),
    # ── T3 laundry-day sitting ──────────────────────────────────────────────
    't3_ctr':        ((0.03, 0.06, 0.09), 'T3: weekly push opens.'),
    't3_act':        ((0.35, 0.50, 0.65), 'T3: opened pushes that start a sitting.'),
    't3_pat':        ((1.10, 1.30, 1.60), 'T3: patience boost from "10 pieces in 5 minutes".'),
}

OPTIONS = {
    'A1': dict(name='Faster single flow', group='Ability', days=3.0, store=False,
               what='Crop optional (photo kept as shot), one-tap accept of the AI guess, details folded away, Save & add another.'),
    'A2': dict(name='Rapid capture', group='Ability', days=7.0, store=False,
               what='Camera stays open: shoot piece after piece, labels run behind, review all at the end.'),
    'A3': dict(name='Batch import from Photos', group='Ability', days=6.0, store=False,
               what='Pick up to 20 photos at once (brief 04).'),
    'A4': dict(name='Flat-lay, several per photo', group='Ability', days=10.0, store=True,
               what='Lay 4-6 pieces on the bed, one photo, Ojo splits them.'),
    'A5': dict(name='Share to Ojo from shops', group='Import', days=7.0, store=True,
               what='Share a product page or screenshot to Ojo from Safari or a shop app.'),
    'A6': dict(name='Forward order emails', group='Import', days=15.0, store=False,
               what='Forward order confirmations to a personal Ojo address.'),
    'A7': dict(name='Barcode scan', group='Import', days=6.0, store=False,
               what='Scan the tag (only works while the tag is on).'),
    'M1': dict(name='First outfit in onboarding', group='Motivation', days=2.5, store=False,
               what='Replace "Name your first closet" with "Add what you\'re wearing: top, bottom, shoes".'),
    'M2': dict(name='Progress and milestones', group='Motivation', days=3.5, store=False,
               what='Outfit-count meter that starts part-filled, front-loaded milestones, next-best-piece hint.'),
    'M3': dict(name='Pro week at 25 pieces', group='Motivation', days=4.0, store=False,
               what='Reach 25 pieces, get seven days of Ojo Pro.'),
    'T1': dict(name='Weather-gap photo prompts', group='Trigger', days=3.0, store=False,
               what='"Cold Thursday. Have a coat? Snap it." Evening push and Home card before any Shop button.'),
    'T2': dict(name='Wear-to-add mornings', group='Trigger', days=5.0, store=False,
               what='"Wore something else" on the outfit card opens a picker that logs today and snaps pieces Ojo has not seen.'),
    'T3': dict(name='Laundry-day sitting', group='Trigger', days=1.5, store=False,
               what='Weekly "Folding laundry? 10 pieces in 5 minutes" with a timer.'),
}

COMBOS = {
    'Quick wins': ['A1', 'M1', 'T1'],
    'Capture engine': ['A1', 'A2', 'A3'],
    'Recommended stack': ['A1', 'A2', 'A3', 'M1', 'M2', 'T1', 'T2'],
    'Stack + Pro week': ['A1', 'A2', 'A3', 'M1', 'M2', 'T1', 'T2', 'M3'],
    'Everything': list(OPTIONS),
}
# A2 and A3 share the review grid, so together they cost less than apart.
SHARED_SAVINGS = {frozenset(['A2', 'A3']): 3.0}
WATERFALL = [['A1'], ['M1'], ['T1'], ['A2', 'A3'], ['M2'], ['T2']]


def build_days(opts):
    days = sum(OPTIONS[o]['days'] for o in opts)
    for pair, saving in SHARED_SAVINGS.items():
        if pair <= set(opts):
            days -= saving
    return days


def tri(rng, spec):
    lo, mode, hi = spec
    return float(rng.triangular(lo, mode, hi))


def draw_params(rng, overrides):
    p = {}
    for key, (spec, _) in PARAMS.items():
        spec = overrides.get(key, spec)
        p[key] = tri(rng, spec)
    return p


def make_people(rng, n, p):
    owned = np.clip(np.round(np.exp(rng.normal(math.log(110), 0.5, n))), 25, 400)
    core = np.round(owned * rng.uniform(0.2, 0.4, n))
    m = rng.beta(2, 3, n)
    return dict(
        n=n, owned=owned, core=core, m=m,
        # Motivated people go past their everyday rotation.
        willing=core + (owned - core) * m ** 2,
        patience=np.exp(rng.normal(math.log(p['patience_med']), 0.7, n)) * (0.6 + 0.8 * m),
        speed=np.exp(rng.normal(0, 0.3, n)),
        has_photos=rng.random(n) < p['p_has_photos'],
        photo_pool=rng.poisson(p['photo_pool'], n),
        online=rng.beta(2, 3, n),
        push_on=rng.random(n) < p['push_on'],
        reach=rng.random(n) >= p['p_never'],
        # Shared random draws, so every scenario sees the same people and luck.
        U=rng.random((24, DAYS, n)),
        Z=np.exp(rng.normal(0, 0.4, (DAYS, n))),
        once=rng.random((16, n)),
    )


class State:
    def __init__(self, ppl):
        n = ppl['n']
        self.pieces = np.zeros(n, int)
        self.counts = np.zeros((n, 6), int)
        self.sessions = np.zeros(n, int)
        self.pro = np.zeros(n, bool)
        self.hit_cap = np.zeros(n, bool)
        self.converted = np.zeros(n, bool)
        self.trial = np.zeros(n, bool)
        self.opened = np.zeros(n, bool)
        self.last_open = np.zeros(n)
        self.done_once = np.zeros((8, n), bool)

    def ready(self):
        c = self.counts
        return ((c[:, TOP] + c[:, MID]) > 0) & (c[:, BOTTOM] > 0) & (c[:, FOOT] > 0)

    def room(self, ppl):
        want = np.maximum(ppl['willing'] - self.pieces, 0)
        cap = np.where(self.pro, 10**6, FREE_CAP - self.pieces)
        return np.where(ppl['reach'], np.maximum(np.minimum(want, cap), 0), 0).astype(int)


def add_pieces(st, idx, k, steer, rng):
    """Add k[i] pieces to person idx[i]; a steered piece fills a missing slot."""
    if len(idx) == 0:
        return
    k = k.astype(int)
    c = st.counts[idx].copy()
    s = rng.binomial(k, np.clip(steer, 0, 1))
    left = k.copy()
    missing = [
        (BOTTOM, c[:, BOTTOM] == 0),
        (FOOT, c[:, FOOT] == 0),
        (TOP, (c[:, TOP] + c[:, MID]) == 0),
        (OUTER, c[:, OUTER] == 0),
    ]
    for col, miss in missing:
        use = miss & (s > 0) & (left > 0)
        c[use, col] += 1
        s[use] -= 1
        left[use] -= 1
    c += rng.multinomial(left, BASE_MIX)
    st.counts[idx] = c
    st.pieces[idx] += k


def after_adding(st, ppl, p, rng, opts):
    """Cap and reward bookkeeping after any adding."""
    at_cap = (~st.pro) & (~st.hit_cap) & (st.pieces >= FREE_CAP) & (ppl['willing'] > FREE_CAP)
    if at_cap.any():
        st.hit_cap |= at_cap
        buys = at_cap & (ppl['once'][0] < p['p_buy'])
        st.pro |= buys
        st.converted |= buys
    if 'M3' in opts:
        reach = (~st.trial) & (st.pieces >= 25)
        if reach.any():
            st.trial |= reach
            pays = reach & (~st.converted) & (ppl['once'][1] < p['m3_conv'])
            st.pro |= pays
            st.converted |= pays


def seconds_per_piece(ppl, p, opts, idx):
    t = np.full(len(idx), p['t_base']) * ppl['speed'][idx]
    if 'A1' in opts:
        t = t * p['a1_t']
    pat_mult = np.ones(len(idx))
    if 'A2' in opts:
        rapid = ppl['once'][2][idx] < p['a2_adopt']
        t = np.where(rapid, np.minimum(t, p['a2_t'] * ppl['speed'][idx]), t)
        pat_mult = np.where(rapid, p['a2_flow'], 1.0)
    if 'A4' in opts:
        flat = ppl['once'][3][idx] < p['a4_adopt']
        t = np.where(flat, np.minimum(t, p['a4_t'] * (1 + p['a4_fail']) * ppl['speed'][idx]), t)
    return t, pat_mult


def sitting(st, ppl, p, rng, opts, mask, d, pat=1.0, steer=0.15, at_least=1, push_to=None):
    """One adding sitting for everyone in mask. Returns who actually added."""
    room = st.room(ppl)
    who = mask & (room > 0)
    idx = np.where(who)[0]
    if len(idx) == 0:
        return who
    t, pat_mult = seconds_per_piece(ppl, p, opts, idx)
    patience = ppl['patience'][idx] * ppl['Z'][d][idx] * (p['fatigue'] ** st.sessions[idx]) * pat * pat_mult
    if 'M2' in opts:
        patience *= p['m2_pat']
    if 'M3' in opts:
        near = np.minimum(st.pieces[idx], 25) / 25.0
        patience *= np.where(st.pieces[idx] < 25, 1 + 0.5 * p['m3_g'] * near, 1.0)
    k = np.floor(patience / t)
    if push_to is not None:
        # A short, named goal ("top, bottom, shoes"): most finish it even
        # when it runs past their usual patience.
        finish = ppl['once'][4][idx] < 0.6
        k = np.where((k < push_to) & finish, push_to, k)
    k = np.clip(k, at_least, room[idx]).astype(int)
    add_pieces(st, idx, k, steer, rng)
    st.sessions[idx] += 1
    after_adding(st, ppl, p, rng, opts)
    if 'A3' in opts:
        batch_import(st, ppl, p, rng, opts, who)
    return who


def batch_import(st, ppl, p, rng, opts, who):
    """First time someone with photos opens the add flow, some import a batch."""
    eligible = who & ppl['has_photos'] & (~st.done_once[0]) & (ppl['once'][5] < p['a3_discover'])
    st.done_once[0] |= who & ppl['has_photos']
    idx = np.where(eligible)[0]
    if len(idx) == 0:
        return
    room = st.room(ppl)[idx]
    k = np.minimum(np.minimum(ppl['photo_pool'][idx], 20), room)
    keep = k > 0
    add_pieces(st, idx[keep], k[keep], 0.15, rng)
    after_adding(st, ppl, p, rng, opts)


def one_off_import(st, ppl, p, rng, opts, mask, k, slot):
    idx = np.where(mask & (~st.done_once[slot]))[0]
    st.done_once[slot] |= mask
    if len(idx) == 0:
        return
    k = np.minimum(np.round(k[idx]).astype(int), st.room(ppl)[idx])
    keep = k > 0
    add_pieces(st, idx[keep], k[keep], 0.15, rng)
    after_adding(st, ppl, p, rng, opts)


def wear_to_add(st, ppl, p, rng, opts, mask, d):
    """Morning card: pieces in today's outfit that Ojo hasn't seen get snapped."""
    idx = np.where(mask & (st.room(ppl) > 0))[0]
    if len(idx) == 0:
        return
    U = ppl['U']
    known = np.minimum(1.0, st.pieces[idx] / np.maximum(ppl['core'][idx], 1)) ** 0.7
    t, pat_mult = seconds_per_piece(ppl, p, opts, idx)
    budget = np.maximum(1, np.floor(0.5 * ppl['patience'][idx] * ppl['Z'][d][idx] * pat_mult / t))
    room = st.room(ppl)[idx]
    added = np.zeros(len(idx), int)
    c = st.counts[idx]
    slots = [
        (TOP, (c[:, TOP] + c[:, MID]) == 0, np.ones(len(idx), bool)),
        (BOTTOM, c[:, BOTTOM] == 0, np.ones(len(idx), bool)),
        (FOOT, c[:, FOOT] == 0, np.ones(len(idx), bool)),
        (OUTER, c[:, OUTER] == 0, U[20][d][idx] < 0.6),  # outer worn on ~60% of late-autumn days
    ]
    for j, (col, none_yet, worn) in enumerate(slots):
        unknown = worn & (none_yet | (U[16 + j][d][idx] > known))
        snap = unknown & (U[12 + j][d][idx] < p['t2_add']) & (added < budget) & (added < room)
        st.counts[idx[snap], col] += 1
        st.pieces[idx[snap]] += 1
        added += snap
    st.sessions[idx[added > 0]] += 1
    after_adding(st, ppl, p, rng, opts)


def simulate(ppl, p, opts, seed):
    rng = np.random.default_rng(seed)
    st = State(ppl)
    U, once, m = ppl['U'], ppl['once'], ppl['m']
    n = ppl['n']
    b = math.log(p['D1'] / p['D30']) / math.log(30)
    steer_org = 0.15 + (0.35 if 'M2' in opts else 0.0)
    active30 = np.zeros(n, bool)

    for d in range(DAYS):
        ready = st.ready()
        if d == 0:
            start = U[0][0] < p['base_start0'] * (0.5 + m)
            if 'M1' in opts:
                guided = (once[6] < 0.85) & (once[7] < p['m1_take'] * (0.6 + 0.8 * m))
                sitting(st, ppl, p, rng, opts, guided, d, pat=1.3, steer=0.95, push_to=3)
                start &= ~guided
            sitting(st, ppl, p, rng, opts, start, d, steer=steer_org)
            continue

        p_open = p['D1'] * d ** (-b) * (0.5 + m) * np.where(ready, p['ready_mult'], 1.0)
        in_app = U[1][d] < np.minimum(p_open, 0.95)
        st.opened |= in_app
        st.last_open = np.where(in_app, d, st.last_open)
        # A push lands less well the longer someone has been away.
        fade = np.exp(-(d - st.last_open) / 7.0)
        if d == DAYS - 1:
            active30 = in_app.copy()

        p_org = p['p_add'] * (0.6 + 0.8 * m)
        if 'M2' in opts:
            p_org = p_org * p['m2_add']
        if 'M3' in opts:
            near = np.minimum(st.pieces, 25) / 25.0
            p_org = p_org * np.where(st.pieces < 25, 1 + p['m3_g'] * near, 1.0)
        organic = in_app & (U[2][d] < p_org)
        if 'A3' in opts:
            # The empty closet leads with "Add several from Photos".
            empty_try = in_app & (st.pieces == 0) & ppl['has_photos'] & (U[3][d] < p['a3_empty'])
            organic |= empty_try
        sitting(st, ppl, p, rng, opts, organic, d, steer=steer_org)

        busy = organic.copy()
        if 'T1' in opts:
            ready = st.ready()
            gap = (~ready) | ((st.counts[:, OUTER] == 0) & (U[4][d] < p['t1_gapday']))
            pushed = gap & ppl['push_on'] & (U[5][d] < 2 / 7)  # at most twice a week
            # An empty closet has no specific gap to name, so its prompt is vaguer.
            ctr = p['t1_ctr'] * fade * np.where(st.pieces == 0, 0.5, 1.0)
            via_push = pushed & (U[6][d] < ctr) & (U[7][d] < p['t1_act'])
            via_card = gap & in_app & (U[8][d] < p['t1_card'])
            t1 = (via_push | via_card) & ~busy
            sitting(st, ppl, p, rng, opts, t1, d, steer=0.85)
            busy |= t1
        if 'T3' in opts and d in (6, 13, 20, 27):
            t3 = ppl['push_on'] & (U[9][d] < p['t3_ctr'] * fade) & (U[10][d] < p['t3_act']) & ~busy
            sitting(st, ppl, p, rng, opts, t3, d, pat=p['t3_pat'], steer=steer_org)
            busy |= t3
        if 'T2' in opts:
            morning = in_app & (U[11][d] < p['t2_log']) & ~busy
            wear_to_add(st, ppl, p, rng, opts, morning, d)

        # One-off imports, on the day each person first comes back.
        back = in_app & (d >= 1)
        if 'A5' in opts:
            adopters = back & (once[8] < p['a5_adopt'] * (0.6 + 0.8 * m))
            k = ppl['owned'] * ppl['online'] * p['a5_avail'] * p['a5_frac']
            one_off_import(st, ppl, p, rng, opts, adopters, k, 1)
        if 'A6' in opts:
            adopters = back & (once[9] < p['a6_adopt'] * (0.6 + 0.8 * m))
            k = ppl['owned'] * ppl['online'] * p['a6_recency'] * p['a6_complete']
            one_off_import(st, ppl, p, rng, opts, adopters, k, 2)
        if 'A7' in opts:
            adopters = (st.sessions > 0) & (once[10] < p['a7_adopt'])
            k = ppl['owned'] * p['a7_cover']
            one_off_import(st, ppl, p, rng, opts, adopters, k, 3)

    ready = st.ready()
    act = st.pieces > 0
    return dict(
        activated=act.mean(),
        outfit_ready=ready.mean(),
        weather_ready=(ready & (st.counts[:, OUTER] > 0)).mean(),
        mean_pieces=st.pieces.mean(),
        median_active=float(np.median(st.pieces[act])) if act.any() else 0.0,
        p10=(st.pieces >= 10).mean(),
        p20=(st.pieces >= 20).mean(),
        hit_cap=st.hit_cap.mean(),
        pro_per_1000=1000 * st.converted.mean(),
        active30=active30.mean(),
    )


def stats_overrides(path):
    """Center the baseline on real numbers from closet-funnel-stats.js."""
    with open(path) as f:
        s = json.load(f)
    o = {}
    spp = (s.get('secondsPerPiece') or {}).get('median')
    if spp and (s['secondsPerPiece'].get('n') or 0) >= 20:
        o['t_base'] = (spp * 0.8, spp, spp * 1.3)
    aged = s.get('accountsAged7d') or 0
    fp = s.get('firstPiece') or {}
    if aged >= 30 and 'd1' in fp:
        share = fp['d1'] / aged
        mode = min(max(share / 0.9, 0.05), 0.8)
        o['base_start0'] = (mode * 0.75, mode, min(mode * 1.3, 0.95))
    first = (s.get('sessions') or {}).get('firstMedian')
    if first and spp:
        pm = first * spp / 0.92
        o['patience_med'] = (pm * 0.75, pm, pm * 1.4)
    return o


def summarize(values):
    a = np.asarray(values)
    return dict(p10=float(np.percentile(a, 10)), median=float(np.median(a)), p90=float(np.percentile(a, 90)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--draws', type=int, default=300)
    ap.add_argument('--users', type=int, default=4000)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--stats', help='JSON printed by scripts/closet-funnel-stats.js')
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), 'results.json'))
    args = ap.parse_args()

    overrides = stats_overrides(args.stats) if args.stats else {}
    scenarios = {'Today': []}
    scenarios.update({k: [k] for k in OPTIONS})
    scenarios.update(COMBOS)
    cum = []
    for i, step in enumerate(WATERFALL):
        cum = cum + step
        scenarios[f'step{i + 1}'] = list(cum)

    results = {name: [] for name in scenarios}
    drawn = []
    master = np.random.default_rng(args.seed)
    for k in range(args.draws):
        p = draw_params(master, overrides)
        drawn.append(p)
        ppl = make_people(np.random.default_rng(master.integers(1 << 31)), args.users, p)
        seed = int(master.integers(1 << 31))
        for name, opts in scenarios.items():
            results[name].append(simulate(ppl, p, set(opts), seed))

    metrics = list(results['Today'][0].keys())
    base = {mtr: np.array([r[mtr] for r in results['Today']]) for mtr in metrics}
    out = dict(draws=args.draws, users=args.users, calibrated=bool(overrides), overrides=overrides,
               scenarios={}, ranking={}, sensitivity={})
    for name, rows in results.items():
        opts = scenarios[name]
        entry = dict(options=opts, build_days=build_days(opts) if opts else 0.0,
                     store_build=any(OPTIONS[o]['store'] for o in opts), level={}, lift={})
        for mtr in metrics:
            vals = np.array([r[mtr] for r in rows])
            entry['level'][mtr] = summarize(vals)
            entry['lift'][mtr] = summarize(vals - base[mtr])
        out['scenarios'][name] = entry

    # How often each single idea lands in the top three, by outfit-ready lift
    # and by lift per build day, across all assumption draws.
    singles = list(OPTIONS)
    lift = np.array([[results[o][k]['outfit_ready'] - base['outfit_ready'][k] for o in singles]
                     for k in range(args.draws)])
    per_day = lift / np.array([OPTIONS[o]['days'] for o in singles])
    for label, mat in (('lift', lift), ('per_day', per_day)):
        order = np.argsort(-mat, axis=1)
        top3 = np.zeros(len(singles))
        first = np.zeros(len(singles))
        for row in order:
            top3[row[:3]] += 1
            first[row[0]] += 1
        out['ranking'][label] = {o: dict(top3=float(top3[i] / args.draws), first=float(first[i] / args.draws))
                                 for i, o in enumerate(singles)}

    # Which assumptions move the recommended stack's lift most (rank correlation).
    stack_lift = np.array([results['Recommended stack'][k]['outfit_ready'] - base['outfit_ready'][k]
                           for k in range(args.draws)])
    base_ready = base['outfit_ready']

    def spearman(x, y):
        rx = np.argsort(np.argsort(x))
        ry = np.argsort(np.argsort(y))
        return float(np.corrcoef(rx, ry)[0, 1])

    for key in PARAMS:
        xs = np.array([d[key] for d in drawn])
        out['sensitivity'][key] = dict(stack_lift=spearman(xs, stack_lift), today_ready=spearman(xs, base_ready))

    out['options'] = OPTIONS
    out['params'] = {k: dict(range=list(overrides.get(k, v[0])), source=v[1]) for k, v in PARAMS.items()}
    with open(args.out, 'w') as f:
        json.dump(out, f, indent=1)

    # Console summary.
    def pct(x):
        return f'{100 * x:5.1f}%'
    t = out['scenarios']['Today']['level']
    print(f'Today (illustrative): outfit-ready {pct(t["outfit_ready"]["median"])}, '
          f'activated {pct(t["activated"]["median"])}, mean pieces {t["mean_pieces"]["median"]:.1f}')
    print(f'{"scenario":28s} {"days":>5s}  {"ready lift (p10..p90)":>26s}  {"pieces lift":>11s}  {"top3":>5s}')
    for name in list(OPTIONS) + list(COMBOS):
        e = out['scenarios'][name]
        l = e['lift']['outfit_ready']
        label = name if name in COMBOS else f'{name} {OPTIONS[name]["name"]}'
        top3 = out['ranking']['lift'].get(name, {}).get('top3')
        print(f'{label:28s} {e["build_days"]:5.1f}  {100 * l["median"]:+6.1f} pp ({100 * l["p10"]:+5.1f}..{100 * l["p90"]:+5.1f})'
              f'  {e["lift"]["mean_pieces"]["median"]:+11.1f}  {"" if top3 is None else f"{100 * top3:4.0f}%"}')
    print(f'\nWrote {args.out}')


if __name__ == '__main__':
    main()
