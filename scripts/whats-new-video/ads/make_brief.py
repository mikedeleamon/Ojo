#!/usr/bin/env python3
"""Write the ad brief page (ads/out/brief.html) that sits beside the ten rendered ads.

    python3 scripts/whats-new-video/ads/make_brief.py

The page loads the videos and covers by relative path from v/, which is how it is
published (index.html + v/<file>). Copy here must match what the videos say.
"""
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out" / "brief.html"

ADS = [
    dict(n=1, slug="01-layers", secs=12.7, who="The commuter",
         person="Leaves early, comes home late, and the day swings 30 degrees in between.",
         hook="Bold numbers", pro=False,
         beats=["40° at 7 AM. 76° by 2 PM. So what do you wear?",
                "Ojo builds the outfit from your own closet.",
                "Then tells you when to lose the jacket. And when it goes back on.",
                "End card: Dress for the whole day, not just the morning."],
         caption="40° when you leave, 76° by lunch. Ojo picks the outfit from your own closet and tells you when the jacket comes off and when it goes back on. Free on iPhone, link in bio.",
         tags="#whattowear #layering #commuterstyle #outfitideas #weatherapp",
         why="The temperature swing is the problem itself, stated in the first frame. The proof is the app's own morning, afternoon and evening layer plan."),
    dict(n=2, slug="02-rain", secs=16.1, who="The city walker",
         person="Walks or takes transit, so rain timing decides the whole outfit.",
         hook="Question", pro=False,
         beats=["Will it rain before you get to the train?",
                "Ojo shows the rain minute by minute.",
                "Swap in the rain coat.",
                "Keep it on till the rain clears. Ojo tells you when to shed it.",
                "End card: Dressed for the rain before it starts."],
         caption="Rain on the way to the train? Ojo shows it minute by minute, swaps your jacket for the rain coat, and tells you when it's safe to take it off. Free on iPhone, link in bio.",
         tags="#rainydayoutfit #commute #whattowear #citystyle #weatherapp",
         why="A specific, local worry with a yes-or-no answer. The tap on Now that opens the minute-by-minute rain is the most distinctive thing on screen."),
    dict(n=3, slug="03-widgets", secs=10.3, who="The glancer",
         person="Won't open another app in the morning. Lives on the Home Screen.",
         hook="“Stop ___”", pro=False,
         beats=["Stop checking the weather just to get dressed.",
                "Your outfit and when to layer, right on your Home Screen.",
                "Tap for the whole day.",
                "End card: Get dressed at a glance."],
         caption="Today's outfit and when to shed the jacket, right on your Home Screen. One glance and you're dressed. Free on iPhone, link in bio.",
         tags="#iphonewidgets #homescreen #iphonetips #whattowear #ootd",
         why="Home Screen setups are their own genre on both platforms. This is the shortest ad, which suits a single idea."),
    dict(n=4, slug="04-tomorrow", secs=12.6, who="The planner",
         person="Lays clothes out the night before. Hates surprises at 7 AM.",
         hook="Time and place (POV)", pro=False,
         beats=["11 PM. No idea what to wear tomorrow?",
                "After 5 PM, keep scrolling into tomorrow.",
                "Snow all day. 27° high. Now you know tonight.",
                "Tomorrow's outfit, picked before bed.",
                "End card: Wake up already knowing what to wear."],
         caption="After 5 PM, keep scrolling past today: Ojo shows tomorrow's forecast and an outfit from your closet, so you can lay it out tonight. Free on iPhone, link in bio.",
         tags="#outfitplanning #nightroutine #winteroutfits #whattowear #snowday",
         why="Rides the night-before outfit-planning habit that already exists on both platforms. Filmed against Anchorage's real forecast, not demo weather."),
    dict(n=5, slug="05-outfit", secs=14.0, who="Nothing to wear",
         person="A full closet, a blank mind, and ten minutes before leaving.",
         hook="Relatable line", pro=False,
         beats=["Full closet. Nothing to wear.",
                "Pick where you're going. Ojo picks the outfit.",
                "Not feeling the shoes? Swap them.",
                "One tap logs it. Ojo learns what you actually wear.",
                "End card: Your closet, styled for today's weather."],
         caption="Pick where you're going (work, a date, the weekend) and Ojo builds the outfit from what you already own, dressed for today's weather. Don't like the shoes? Swap them. Free on iPhone, link in bio.",
         tags="#nothingtowear #outfitideas #ootd #capsulewardrobe #closetorganization",
         why="The broadest problem in the set, so it's the best candidate for reach. It shows the full daily loop in 14 seconds: pick, swap, log."),
    dict(n=6, slug="06-import", secs=10.9, who="The organizer",
         person="Wants a digital closet but dreads photographing everything.",
         hook="Promise", pro=False,
         beats=["Add up to 20 pieces at once. Straight from your camera roll.",
                "Ojo works out what each piece is.",
                "Not sure what it is? Pick one of three guesses.",
                "End card: Snap it. Sort it. Wear it. Free for your first 40 pieces."],
         caption="Building a digital closet doesn't have to take a weekend. Pick up to 20 photos at once, and when Ojo isn't sure what a piece is, tap one of its three guesses. Free for your first 40 pieces, link in bio.",
         tags="#digitalcloset #closetorganization #wardrobeapp #capsulewardrobe #closetcleanout",
         why="Adding clothes is the first big job for a new user, so an ad that makes it look fast does two jobs: it brings installs, and it sets people up to stay."),
    dict(n=7, slug="07-trip", secs=14.7, who="The traveler",
         person="Packs for the forecast they hope for, not the one they get.",
         hook="Story question", pro=False,
         beats=["Packing for New York in December?",
                "Pick your dates.",
                "Ojo checks the forecast for every day.",
                "Then it writes your packing list.",
                "Free plans one trip at a time. Ojo Pro keeps every trip.",
                "End card: Pack for the weather you'll actually get."],
         caption="Tell Ojo where and when. It checks the forecast for each day of the trip, plans the outfits from your closet and writes the packing list. Free plans one trip at a time; Ojo Pro keeps every trip. Link in bio.",
         tags="#packingtips #travelpacking #carryononly #whattopack #nyctravel",
         why="Packing videos are a steady genre. The beat on saved trips is a gentle Pro hook for someone who already got value."),
    dict(n=8, slug="08-styledna", secs=10.7, who="The style-curious",
         person="Loves a personality label and shares it.",
         hook="Curiosity question", pro=True,
         beats=["What's your style actually called?",
                "Learned from the outfits you actually wore.",
                "Then share it to your Story.",
                "End card: Meet your Style DNA. Ojo Pro: $2.99 a month or $19.99 a year."],
         caption="Log what you wear and Ojo names your style. This closet is The Midnight Classicist. What's yours? Style DNA is part of Ojo Pro. Link in bio.",
         tags="#personalstyle #whatsmystyle #styleinspo #fashiontok #outfitideas",
         why="The only feature that people share for themselves, and the Instagram Story card puts Ojo's name on every share. Price is on the end card, so a tap means intent."),
    dict(n=9, slug="09-insights", secs=12.2, who="The conscious spender",
         person="Cares about cost per wear and buying less.",
         hook="Hard number", pro=False,
         beats=["53 pieces. Only 29 worn this quarter.",
                "That tee: $0.25 a wear. That jacket: $171.",
                "Pieces you never wear? Queue them to donate.",
                "End card: Wear more of what you already own."],
         caption="Cost per wear, the pieces you haven't touched in months, and a donation list for the ones you're ready to let go. All free in Ojo, link in bio.",
         tags="#costperwear #slowfashion #declutter #closetcleanout #sustainablefashion",
         why="Numbers about your own closet are hard to scroll past, and the donation queue gives the viewer an action, not only a fact."),
    dict(n=10, slug="10-paywall", secs=14.0, who="The skeptic",
         person="Will pay for an app, but wants to know exactly what for.",
         hook="Price question", pro=True,
         beats=["What does $1.66 a month actually get you?",
                "Your Style DNA, learned from what you wear.",
                "Free covers 40 pieces, one closet and one trip. Pro takes the limits off.",
                "$2.99 a month, or $19.99 a year. That's $1.66 a month.",
                "End card: Start free. Upgrade when you outgrow it."],
         caption="Free covers your daily outfit, layering, rain timing, widgets, trips and insights for up to 40 pieces. Ojo Pro is $2.99 a month or $19.99 a year and adds your Style DNA, plus no limits on pieces, closets or saved trips. Link in bio.",
         tags="#appsworthit #iphoneapps #whattowear #wardrobeapp #outfitideas",
         why="Made for retargeting people who already installed or watched another ad. Saying the price plainly filters for people who will convert, which is the number that matters."),
]

CHECKS = [
    ("Add a sound when you post.",
     "The videos are silent on purpose. Pick a track from TikTok's Commercial Music Library or Instagram's licensed audio at upload, so it's cleared for business accounts."),
    ("Check the paywall on the App Store build before posting ad 10.",
     "The dev build's paywall says “Start 7 days free”, but that comes from StoreKit's intro offer, which the live products may not have. Ad 10 is cropped above that button. If the store build shows the trial, a version that shows it can be rendered with --trial."),
    ("Re-shoot the closet photos before paying to promote anything.",
     "Several demo pieces are retailer product photos, and a few show brand logos (Timberland boots, a Ferragamo piece, a logo cap). Fine for testing organically, but use your own clothes before ad money is behind them. Ad 6 shows the photos largest."),
    ("Re-film ad 6 on a real iPhone when you can.",
     "In the Simulator, Ojo's on-device guesses were slow and often wrong (sandals came back as a teal T-shirt). The ad only shows a correct pick, but a phone recording will look faster and more honest."),
    ("Keep the small print.",
     "Each ad says “Demo account” and, where the weather was set by hand, “demo weather”. The rain, Denver and widget forecasts were set for filming; the Anchorage and New York trip forecasts are real."),
]

PLAN = [
    ("Weeks 1 and 2: post organically",
     "One ad a day, alternating TikTok and Instagram Reels, the same video on both. Pin a first comment with the App Store link and use the caption below each video. Ads 1, 2, 5 and 9 go first: they have the broadest problems."),
    ("Give every video its own link",
     "Make one App Store Connect campaign link per video (the campaign token is the video's name, such as layers or rain), so App Analytics shows which video brought downloads. For the Pro ads, also compare new Ojo Pro subscriptions in RevenueCat in the days after each post."),
    ("Watch the first three seconds",
     "For each video, compare how many viewers stay past three seconds and how many tap through. A video that holds viewers but gets no taps needs a new end; one that loses them in the first second needs a new hook. Change one thing at a time."),
    ("Pay only behind proven videos",
     "Promote the top two or three as Spark Ads on TikTok and boosted Reels on Instagram, with three to five videos per ad group, inside the monthly budget. Keep a video running only while it brings subscribers at under $17 each, and judge it by trials that convert to paid, not by the cost of a trial."),
    ("Refresh about every week",
     "Short videos wear out in about a week of paid delivery. Re-cut the winners with a new hook line or a new sky rather than starting over; the compositor makes a new version in under a minute."),
]

RESEARCH = [
    ("Hook first, product by second three.",
     "TikTok's own guidance puts the proposition in the first three seconds; app-ad studios report that ads which hook in 1.5 to 3 seconds and show the product by about three seconds do best.",
     [("TikTok creative best practices", "https://ads.tiktok.com/help/article/creative-best-practices"),
      ("RocketShip HQ on mobile ad hooks", "https://www.rocketshiphq.com/four-mobile-ad-hooks-subscription-apps/")]),
    ("One feature per video.",
     "Single-feature demos beat feature tours for app installs, so each ad here shows one feature for one kind of person.",
     [("RocketShip HQ on what makes a good app video ad", "https://www.rocketshiphq.com/what-makes-good-video-ad-mobile-apps/")]),
    ("Short for reach, a little longer to sell a subscription.",
     "Common guidance from app-ad studios is about 9 to 15 seconds for installs and 15 to 25 seconds when the ad needs proof before a subscription. These run 10 to 16 seconds.",
     []),
    ("Test a few videos at a time.",
     "Three to five videos per ad group gives the platform room to pick a winner without spreading a small budget too thin.",
     [("RevenueCat: Meta ad testing frameworks for subscription apps", "https://www.revenuecat.com/blog/growth/7-meta-ad-testing-frameworks-for-subscription-apps")]),
    ("Text carries the message; keep it out from under the app's buttons.",
     "Many people scroll with sound off, and Reels and TikTok cover roughly the top 250 px, the bottom 350 px and a right-hand column. Every line here sits inside that area.",
     [("TikTok creative best practices", "https://ads.tiktok.com/help/article/creative-best-practices")]),
    ("Soft calls to action and varied hooks.",
     "Soft calls to action like “Free on iPhone” with the App Store badge suit creator-style video better than hard-sell lines; hooks should vary (question, number, “stop ___”, point of view) so each video can find its own audience.",
     [("Airbridge: hooks and soft CTAs", "https://www.airbridge.io/en/resources/handbook/ugc/04-hooks-and-soft-cta")]),
    ("Judge subscriptions by what converts.",
     "Cost per trial can look good while trials don't convert. Judge each video by subscribers who pay.",
     [("RevenueCat: State of Subscription Apps", "https://www.revenuecat.com/state-of-subscription-apps")]),
]

PROBLEMS = [
    ("Snow is called rain in the layering plan.",
     "At 16°F with snow, Home's layer plan says “Rain starts — keep Black jacket on” and “Rain clears — safe to shed layers”, and the widget repeats it. The cut of ad 4 skips past it."),
    ("Trips pack shorts for a freezing city.",
     "For New York at 26° to 42°F, TripFit planned denim shorts and packed them, listed jeans and shorts under Tops, and gave Monday and Thursday the same outfit. Ad 7 crops around it."),
    ("The rain coat scores the same as the leather jacket in rain.",
     "In the swap sheet every jacket shows “Same score 81” while it's raining, so the swap looks like taste rather than advice."),
    ("Style DNA shows “Usually dressed for 88°F” in December.",
     "On the demo account, which is mostly winter logs. Ad 8 crops it out."),
    ("Occasion chips barely change the outfit.",
     "Everyday, Work and Date gave nearly the same outfit, with only the jacket changing. That's fine for ad 5, but worth a look before anyone films it on a real closet."),
]

def ad_html(a: dict) -> str:
    beats = "".join(f"<li>{escape(b)}</li>" for b in a["beats"])
    pro = '<span class="pro">Ojo Pro</span>' if a["pro"] else '<span class="free">Free feature</span>'
    cid = f"cap{a['n']}"
    return f"""
<article class="ad" id="ad-{a['n']}">
  <video src="v/{a['slug']}.mp4" poster="v/{a['slug']}-cover.jpg" controls playsinline preload="none" muted loop></video>
  <div class="txt">
    <p class="meta">Ad {a['n']} · {a['secs']:.0f} seconds · {escape(a['hook'])} hook {pro}</p>
    <h3>{escape(a['who'])}</h3>
    <p class="person">{escape(a['person'])}</p>
    <h4>On screen</h4>
    <ol class="beats">{beats}</ol>
    <h4>Caption</h4>
    <div class="copyrow"><p class="caption" id="{cid}">{escape(a['caption'])}<br><span class="tags">{escape(a['tags'])}</span></p>
    <button type="button" class="copy" data-for="{cid}">Copy</button></div>
    <p class="why">{escape(a['why'])}</p>
  </div>
</article>"""


def page() -> str:
    rail = "".join(
        f'<a class="tile" href="#ad-{a["n"]}"><img src="v/{a["slug"]}-cover.jpg" alt="Ad {a["n"]}: {escape(a["who"])}" loading="lazy"><span>{a["n"]}. {escape(a["who"])}</span></a>'
        for a in ADS)
    checks = "".join(f"<li><b>{escape(h)}</b> {escape(t)}</li>" for h, t in CHECKS)
    plan = "".join(f'<li><h4>{escape(h)}</h4><p>{escape(t)}</p></li>' for h, t in PLAN)
    research = "".join(
        f'<li><b>{escape(h)}</b> {escape(t)}' + (' <span class="src">' +
        " · ".join(f'<a href="{escape(u)}">{escape(n)}</a>' for n, u in links) + "</span>" if links else "") + "</li>"
        for h, t, links in RESEARCH)
    problems = "".join(f"<li><b>{escape(h)}</b> {escape(t)}</li>" for h, t in PROBLEMS)
    ads = "".join(ad_html(a) for a in ADS)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ojo ad pack</title>
<meta name="claude:search" content="Ten short vertical video ads for the Ojo outfit-forecast iPhone app, made for Instagram Reels and TikTok from real app footage. Each ad has a playable video, the on-screen lines, a caption with hashtags to copy, and why it should work, followed by a posting and testing plan, research notes with sources, and app issues found while filming. Looks like a dark navy campaign brief with phone-shaped video thumbnails.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Outfit:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{{color-scheme:dark;--bg:#0b1426;--band:#102039;--panel:#14284a;--ink:#f3f6fb;--muted:#a9b8cf;--sky:#7cc4f5;--pro:#6ee7a8;--line:#24395e}}
:root[data-theme=light],:root[data-theme=dark]{{color-scheme:dark}}
*{{box-sizing:border-box;min-width:0}}
html{{scroll-padding-top:72px}}
body{{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.55 Outfit,system-ui,sans-serif;overflow-x:clip}}
.band{{padding-block:clamp(28px,4vw,60px);padding-inline:max(5vw,16px)}}
.wrap{{max-width:1240px;margin:0 auto}}
h1,h2,h3{{font-family:"DM Serif Display",Georgia,serif;font-weight:400;line-height:1.05;margin:0}}
h1{{font-size:clamp(36px,5vw,52px)}}
h2{{font-size:clamp(28px,3.4vw,40px);margin-bottom:18px}}
h3{{font-size:30px;margin:4px 0 6px}}
h4{{font:600 14px/1.3 Outfit,sans-serif;color:var(--sky);margin:18px 0 6px}}
a{{color:var(--sky)}}
.lede{{font-size:19px;max-width:62ch;color:#dfe7f3;margin:14px 0 0}}
.hero{{background:linear-gradient(180deg,#0f2a52 0%,#0b1426 100%)}}
.rail{{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:26px 0 8px}}
.tile{{flex:none;width:clamp(132px,15vw,170px);scroll-snap-align:start;text-decoration:none;color:var(--ink)}}
.tile img{{width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:18px;display:block;border:1px solid var(--line)}}
.tile span{{display:block;font-size:14px;margin-top:8px;color:var(--muted)}}
.nav{{display:flex;gap:18px;overflow-x:auto;padding:14px 0 0;font-size:15px}}
.nav a{{flex:none;text-decoration:none}}
.todo{{background:var(--band)}}
.todo ol,.plain{{margin:0;padding-left:22px;max-width:75ch}}
.todo li,.plain li{{margin-bottom:12px}}
.ad{{display:grid;grid-template-columns:minmax(0,270px) minmax(0,1fr);gap:clamp(18px,3vw,40px);padding:30px 0;border-top:1px solid var(--line)}}
.ad video{{width:100%;aspect-ratio:9/16;border-radius:22px;background:#000;border:1px solid var(--line)}}
.meta{{margin:0;color:var(--muted);font-size:14px}}
.pro,.free{{display:inline-block;margin-left:6px;padding:1px 9px;border-radius:99px;font-size:13px}}
.pro{{background:#173d2e;color:var(--pro)}}
.free{{background:#18304f;color:var(--sky)}}
.person{{margin:0;color:#dfe7f3;max-width:60ch}}
.beats{{margin:0;padding-left:20px;max-width:62ch}}
.beats li{{margin-bottom:4px}}
.copyrow{{display:flex;gap:12px;align-items:flex-start;background:var(--panel);border-radius:14px;padding:14px 14px 14px 16px;max-width:70ch}}
.caption{{margin:0;flex:1}}
.tags{{color:var(--sky);font-size:15px}}
.copy{{flex:none;min-height:44px;min-width:72px;border-radius:12px;border:1px solid #3b5a8a;background:#1d3760;color:var(--ink);font:500 15px Outfit,sans-serif;cursor:pointer}}
.copy:focus-visible{{outline:2px solid var(--sky);outline-offset:2px}}
.why{{color:var(--muted);max-width:66ch;margin:14px 0 0}}
.steps{{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px}}
.steps li{{background:var(--panel);border-radius:16px;padding:16px 18px}}
.steps h4{{margin-top:0;font-size:16px;color:var(--ink)}}
.steps p{{margin:0;color:#d3ddec;font-size:15.5px}}
.src{{display:block;font-size:14px;color:var(--muted);margin-top:2px}}
.two{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:clamp(20px,4vw,56px)}}
code{{background:var(--panel);padding:2px 6px;border-radius:6px;font-size:14px;overflow-wrap:anywhere}}
.small{{color:var(--muted);font-size:14px}}
@media(max-width:640px){{.ad{{grid-template-columns:minmax(0,1fr)}}.ad video{{max-width:300px}}}}
</style>
</head>
<body>
<header class="band hero"><div class="wrap">
<h1>Ten Reels and TikToks for Ojo</h1>
<p class="lede">One feature per video, each aimed at one kind of person, built from real app footage on Ojo's own skies. Every video opens on its hook and ends on the App Store badge. Post them organically first, give each its own App Store link, and put money only behind the ones that bring subscribers at under $17 each.</p>
<div class="rail" aria-label="The ten ads">{rail}</div>
<nav class="nav"><a href="#before">Before you post</a><a href="#ads">The ten ads</a><a href="#plan">Posting plan</a><a href="#research">Research</a><a href="#problems">Problems found</a><a href="#files">Files</a></nav>
</div></header>

<section class="band todo" id="before"><div class="wrap">
<h2>Before you post</h2>
<ol>{checks}</ol>
</div></section>

<section class="band" id="ads"><div class="wrap">
<h2>The ten ads</h2>
<p class="small">1080×1920, 30 fps, 10 to 16 seconds, silent. All on-screen text sits inside the Reels and TikTok safe area. Ads 8 and 10 sell Ojo Pro; the rest show free features.</p>
{ads}
</div></section>

<section class="band todo" id="plan"><div class="wrap">
<h2>Posting and testing plan</h2>
<ol class="steps">{plan}</ol>
</div></section>

<section class="band" id="research"><div class="wrap two">
<div>
<h2>What the research says</h2>
<ul class="plain">{research}</ul>
</div>
<div id="problems">
<h2>Problems found while filming</h2>
<p class="small">These are in the app, not the videos. Each ad is cut around them.</p>
<ul class="plain">{problems}</ul>
</div>
</div></section>

<section class="band todo" id="files"><div class="wrap">
<h2>Files</h2>
<p>The finished videos and their cover frames are in <code>scripts/whats-new-video/ads/out/</code>. They're gitignored, like the footage in <code>ads/footage/</code>. To change a line, a crop or a sky, edit <code>scripts/whats-new-video/ads/compose_ads.py</code> and run it: <code>--only 05</code> renders one ad, <code>--paid</code> drops “Link in bio” from the end cards for paid placements, and <code>--trial</code> shows the free-trial button in ad 10.</p>
</div></section>

<script>
{{
  for (const b of document.querySelectorAll('.copy')) {{
    b.addEventListener('click', async () => {{
      const el = document.getElementById(b.dataset.for);
      try {{
        await navigator.clipboard.writeText(el.innerText.trim());
        b.textContent = 'Copied';
      }} catch (e) {{
        const r = document.createRange(); r.selectNodeContents(el);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        b.textContent = 'Selected';
      }}
      setTimeout(() => {{ b.textContent = 'Copy'; }}, 1600);
    }});
  }}
}}
</script>
</body>
</html>
"""


if __name__ == "__main__":
    OUT.write_text(page())
    print(OUT)
