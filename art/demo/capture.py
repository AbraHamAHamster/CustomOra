from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

for family in ("space-grotesk", "inter"):
    for weight in (450, 560, 650, 720):
        f = TTFont(
            "../../node_modules/@fontsource-variable/"
            + family
            + "/files/"
            + family
            + "-latin-wght-normal.woff2"
        )
        f.flavor = None
        instantiateVariableFont(f, {"wght": min(700, weight)}, inplace=True).save(
            family + str(weight) + ".ttf"
        )
Path("shots").mkdir(exist_ok=True)
with sync_playwright() as py:
    b = py.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_PATH"),
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    page = b.new_page(
        viewport={"width": 1280, "height": 1580},
        device_scale_factor=2,
        reduced_motion="reduce",
    )
    page.set_default_timeout(25000)
    page.on("pageerror", lambda e: print("Error", e))
    for key, file, w in [
        ("mark", "../../public/customora.svg", 170),
        ("meteora", "../../public/meteora.svg", 200),
        ("ember", "../../docs/demo/ember.svg", 512),
    ]:
        page.set_content(
            '<body style="margin:0;background:transparent">'
            + Path(file).read_text()
            + f"<style>svg{{width:{w / 2}px;height:{w / 2}px}}</style></body>"
        )
        page.locator("svg").screenshot(path=key + ".png", omit_background=True)
    button = lambda n: page.get_by_role("button", name=n, exact=True)
    link = lambda n: page.get_by_role("link", name=n, exact=True)
    field = lambda n: page.get_by_label(n, exact=True)
    page.goto("http://localhost:4173/", wait_until="networkidle")
    selectors = [
        ".config",
        ".panel-head",
        ".fields",
        ".identity",
        ".logo-input",
        "#supply",
        ".supply-field",
        ".protocols",
        ".shapes",
        ".curve-heading",
        ".target-box",
        ".buy",
        ".float",
        ".alert",
        ".preview",
        ".plot",
        ".metrics",
        ".allocation",
        ".actions",
        ".hero",
        ".presets",
        ".compare",
        ".route-grid",
        ".example-content",
        ".route-card",
        "dialog",
        ".modal-content",
        ".token-line",
        ".details",
        ".check",
        ".toast",
        ".inset",
        ".bend",
        "nav",
    ]
    db = {}

    def grab(key, part=None):
        page.mouse.move(6, 16)
        page.evaluate("document.activeElement.blur()")
        if key == "saved":
            page.wait_for_timeout(100)
        file = Path("shots/" + key + ".png")
        db[key] = page.evaluate(
            """sels=>{
    const out={};
    function add(n,el){if(el){let {x,y,width,height}=el.getBoundingClientRect();out[n]=[x,y,width,height]}}
    sels.forEach(q=>add(q,document.querySelector(q)))
    document.querySelectorAll('a,input,button,.details>div,.legend').forEach(el=>add((el.getAttribute('aria-label')||el.innerText||el.id||el.title||'').trim().split('\\n')[0],el))
    return out;
    }""",
            selectors,
        )
        if not file.exists():
            kw = (
                {}
                if part is None
                else {"clip": dict(zip(["x", "y", "width", "height"], part))}
            )
            page.screenshot(path=str(file), **kw)
        Path("boxes.json").write_text(json.dumps(db, indent=1))
        print(key, flush=True)

    def slide(label, v):
        field(label).evaluate(
            """(el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, String(v));el.dispatchEvent(new Event('input',{bubbles:true}))}""",
            v,
        )

    grab("home")
    page.locator(".compare").click()
    grab("compare")
    link("Use Meteora").click()
    # Keep the desktop studio aligned with the pointer and clip coordinates.
    page.add_style_tag(content=".top { height: 76px }")
    page.wait_for_timeout(240)
    grab("empty")
    for n in range(1, 6):
        field("Token name").fill("Ember"[:n])
        grab("name" + str(n), [140, 395, 510, 120])
    for n in range(1, 5):
        field("Symbol").fill("EMBR"[:n])
        grab("symbol" + str(n), [140, 395, 510, 120])
    field("Upload token logo").set_input_files("ember.png")
    page.locator(".logo-input img").wait_for()
    grab("billion")
    button("100").click()
    grab("hundred")
    button("Custom").click()
    grab("custom")
    for i in range(1, 16):
        slide("Early pricing", -2 * i)
        grab("bend" + str(i))
    for i in range(1, 21):
        slide("Migration threshold in SOL", 80 + 2 * i)
        grab("target" + str(i))
    field("Low float mode").click()
    grab("vest0")
    for i in range(1, 16):
        slide("Vested percentage", 70 - 3 * i)
        grab("vest" + str(i))
    field("Creator buy").fill("10")
    grab("over")
    print(page.locator(".alert").inner_text())
    field("Creator buy").fill("0.5")
    grab("valid")
    button("Review launch").click()
    page.get_by_text("Meteora SDK configuration checked").wait_for()
    print(page.locator("dialog").inner_text(), flush=True)
    grab("review")
    with page.expect_download() as dl:
        button("Export plan").click()
    dl.value.save_as("meteoraplan.json")
    button("Edit settings").click()
    button("Save draft").click()
    grab("saved")
    button("Use standard").click()
    grab("restored")
    button("Raydium LaunchLab").click()
    page.get_by_text("Checking Raydium limits…").wait_for(state="hidden")
    print(page.locator(".config").inner_text()[:560])
    grab("raywarn")
    button("1B").click()
    grab("rayvalid")
    button("Review launch").click()
    page.get_by_text("Raydium SDK reserves calculated").wait_for()
    print(page.locator("dialog").inner_text())
    grab("rayreview")
    with page.expect_download() as dl:
        button("Export plan").click()
    print(dl.value.suggested_filename)
    dl.value.save_as("rayplan.json")
    b.close()
