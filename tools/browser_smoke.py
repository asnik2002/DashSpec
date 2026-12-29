"""Optional local-only browser smoke; use already-installed Playwright/Chromium."""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import sys
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def main():
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT/"web")))
    Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}/"
    try:
        with sync_playwright() as p:
            path=sys.argv[1] if len(sys.argv)>1 else None
            browser=p.chromium.launch(executable_path=path,headless=True,args=["--no-sandbox"])
            page=browser.new_page(viewport={"width":1440,"height":900})
            errors=[];external=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            def route(r):
                if not r.request.url.startswith(url):
                    external.append(r.request.url);r.abort()
                else:r.continue_()
            page.route("**/*",route)
            page.goto(url);page.wait_for_selector(".overview-evidence",timeout=90000)
            assert page.locator(".startup-tile").count()==20
            for selector in ["#enterpriseMode","#enterpriseDaily",'a[href="pilot-wizard.html"]','a[href="lab-report.html"]']:
                assert page.locator(selector).count()==1 and not page.locator(selector).is_visible()
            page.click("#openSettings")
            page.click("#settingsNav [data-section=connections]")
            assert page.locator("#enterpriseMode").is_visible()
            assert page.locator('a[href="pilot-wizard.html"]').is_visible()
            name=page.locator("#connectionMapping input[type=text]").first
            name.fill("ExamplePrograms")
            page.click("#settingsNav [data-section=general]")
            assert not page.locator("#connectionSettings").is_visible()
            page.click("#settingsNav [data-section=connections]")
            assert name.input_value()=="ExamplePrograms"
            page.locator("#settingsDialog").get_by_role("button",name="Закрыть").click()
            assert not page.locator("#enterpriseMode").is_visible()
            assert page.locator("#channel").is_disabled()
            assert "AutoCAD" in page.locator("#product").inner_text()
            page.fill("#to","2026-12-26")
            page.fill("#from","2026-12-25")
            def choose_products(*names):
                picker=page.locator("#product + .dimension-picker")
                if not picker.evaluate("(e)=>e.open"): picker.locator("summary").click()
                picker.get_by_role("button",name="Очистить",exact=True).click()
                for name in names:
                    picker.locator("input[type=search]").fill(name)
                    picker.locator(".dimension-list label").get_by_text(name,exact=True).click()
                picker.get_by_role("button",name="Применить",exact=True).click()
            choose_products("Civil 3D","AutoCAD")
            assert set(page.locator("#product").evaluate("(e)=>Array.from(e.selectedOptions,o=>o.value)"))=={"Civil 3D","AutoCAD"}
            choose_products("Civil 3D")
            page.wait_for_function("document.querySelector('.overview-evidence')!==null")
            page.click("[data-view=programs]")
            assert page.input_value("#product")=="Civil 3D"
            assert page.input_value("#from")=="2026-12-25"
            page.click("[data-view=overview]")
            assert page.input_value("#product")=="Civil 3D"
            choose_products()
            page.fill("#from","2026-10-28");page.fill("#to","2026-12-26")
            page.click("[data-view=programs]");page.wait_for_selector(".report-trend canvas")
            assert page.locator(".report-kpi").nth(5).inner_text().replace(",","").replace(" ","").endswith("49812")
            assert page.locator(".report-matrix button").count()==720
            assert page.locator(".report-panel").count()==7
            assert page.locator("[data-widget=gantt] .gantt-interval").count()>0
            gantt=page.locator("[data-widget=gantt] .poll-gantt")
            grid=gantt.locator(".gantt-grid")
            track=grid.locator(".gantt-track").first
            track.scroll_into_view_if_needed()
            grid.evaluate("(e)=>{e.dataset.auditSelectionGrid='retained'}")
            box=track.bounding_box()
            assert box and box["width"]>40
            page.mouse.move(box["x"]+box["width"]*.2,box["y"]+box["height"]/2)
            page.mouse.down()
            page.mouse.move(box["x"]+box["width"]*.4,box["y"]+box["height"]/2,steps=5)
            page.mouse.up()
            assert grid.get_attribute("data-audit-selection-grid")=="retained"
            assert grid.evaluate("(e)=>e.classList.contains('gantt-has-selection')")
            assert grid.locator(".gantt-selection").count()==0
            assert track.evaluate("(e)=>getComputedStyle(e,'::after').content")!="none"
            gantt.get_by_role("button",name="Сброс выделения",exact=True).click()
            assert not grid.evaluate("(e)=>e.classList.contains('gantt-has-selection')")
            assert grid.get_attribute("data-audit-selection-grid")=="retained"
            assert page.locator("[data-widget=table] .poll-gantt").count()==0
            assert page.locator("[data-widget=table] .paged-report").count()==2
            assert page.locator(".poll-gantt .gantt-name").count()>0
            page.click("#openSettings")
            assert page.locator("#settingsDialog").is_visible()
            assert page.locator("#settingsNav [aria-current=page]").get_attribute("data-section")=="programs"
            assert not page.locator("#connectionSettings").is_visible()
            page.click("#settingsNav [data-section=connections]")
            assert page.locator("#connectionMapping input[type=text]").first.input_value()=="ExamplePrograms"
            assert page.locator("#enterpriseMode").input_value()=="fixture"
            page.click("#settingsNav [data-section=filtersTitle]")
            checks=page.locator(".dimension-visibility input[type=checkbox]")
            assert checks.count()==3
            assert all(x==[13,13] for x in checks.evaluate_all("(els)=>els.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height])"))
            checks.first.uncheck()
            assert page.locator("#product").evaluate("(e)=>e.parentElement.hidden")
            checks.first.check()
            page.click("#settingsNav [data-section=users]")
            assert page.locator("#settingsBody .report-config-card").count()==10
            page.get_by_label("Имя нового шаблона").fill("Fixture QA")
            page.get_by_role("button",name="Сохранить шаблон",exact=True).click()
            assert "Fixture QA" in page.get_by_label("Сохранённые шаблоны").inner_text()
            page.get_by_role("button",name="Предпросмотр шаблона",exact=True).click()
            card=page.locator("#settingsBody .report-config-card").filter(has=page.locator("legend",has_text="Динамика среднего"))
            card.get_by_label("Высота, px").fill("420")
            card.get_by_label("Высота, px").press("Tab")
            page.locator("#settingsBody").get_by_role("button",name="Опубликовать изменения").click()
            page.locator("#settingsDialog").get_by_role("button",name="Закрыть").click()
            page.click("[data-view=users]")
            assert page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")=="420px"
            assert "Профиль пользователя" in page.locator("[data-widget=table] h2").inner_text()
            page.click("[data-view=computers]")
            assert "Профиль компьютера" in page.locator("[data-widget=table] h2").inner_text()
            page.click("#openHelp");page.fill("#helpSearch","микрофон")
            assert "Голос" in page.locator("#helpContent").inner_text()
            page.locator("#helpDialog").get_by_role("button",name="Закрыть").click()
            page.click("#openVoice")
            assert page.locator("#voiceDialog").is_visible()
            page.locator("#voiceBody input[type=text]").fill("по программам")
            page.locator("#voiceBody").get_by_role("button",name="Проверить и выполнить").click()
            assert page.locator("#title").inner_text()=="По программам"
            page.click("#openSettings");assert page.locator("#settingsNav [aria-current=page]").get_attribute("data-section")=="programs"
            assert page.locator("#reports .report-config").count()==0
            page.click("#settingsNav [data-section=editor]")
            assert page.locator("#settingsBody #config").is_visible()
            page.locator("#settingsDialog").get_by_role("button",name="Закрыть").click()
            assert page.locator("#editor #config").is_visible()
            page.click("[data-view=programs]")
            page.fill("#from","2026-12-26");page.fill("#to","2026-12-24")
            assert page.input_value("#from")=="2026-12-24"
            page.fill("#from","2026-12-26");assert page.input_value("#to")=="2026-12-26"
            page.click("#resetFilters")
            page.locator("[data-widget=ranking] .report-heading-text").click()
            assert not page.locator("#product + .dimension-picker").evaluate("(e)=>e.open")
            assert page.locator("#licenseForecast").count()==1
            assert page.locator("#licenseForecast").evaluate("(e)=>e.nextElementSibling.classList.contains('report-grid')")
            assert page.locator(".concurrent-chart-type + .chart-fullscreen").count()>=1
            choose_products("AutoCAD")
            assert page.input_value("#product")=="AutoCAD"
            page.click("#resetFilters")
            assert page.locator("#openSettings").get_attribute("title")
            # Ctrl pointer drag: move a widget onto another visible grid widget.
            source=page.locator("[data-widget=trend] h2");target=page.locator("[data-widget=ranking] h2")
            source.scroll_into_view_if_needed();a=source.bounding_box();b=target.bounding_box()
            before_order=page.locator(".report-panel").evaluate_all("(els)=>els.map(e=>e.dataset.widget)")
            page.keyboard.down("Control");page.mouse.move(a["x"]+10,a["y"]+10);page.mouse.down()
            page.mouse.move(b["x"]+10,b["y"]+10,steps=8);page.mouse.up();page.keyboard.up("Control")
            assert page.locator(".report-panel").evaluate_all("(els)=>els.map(e=>e.dataset.widget)")!=before_order
            page.get_by_role("button",name="Отменить предпросмотр отчётов").click()
            before=page.locator(".report-range").inner_text()
            page.locator(".report-trend canvas").hover();page.keyboard.down("Control");page.mouse.wheel(0,-100);page.keyboard.up("Control")
            assert page.locator(".report-range").inner_text()!=before
            page.get_by_role("button",name="Сброс масштаба").click()
            assert page.locator(".report-range").inner_text()==before
            box=page.locator(".report-trend canvas").bounding_box()
            page.mouse.move(box["x"]+box["width"]*.25,box["y"]+80);page.mouse.down()
            page.mouse.move(box["x"]+box["width"]*.75,box["y"]+80,steps=5);page.mouse.up()
            assert page.locator(".report-range").inner_text()!=before
            page.click("#openSettings")
            card=page.locator("#settingsBody .report-config-card").filter(has=page.locator("legend",has_text="Динамика среднего"))
            card.locator("select").select_option("area")
            card.get_by_label("Высота, px").fill("400")
            card.get_by_label("Высота, px").press("Tab")
            assert page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")=="400px"
            assert page.locator(".report-draft").is_visible()
            page.locator("#settingsBody").get_by_role("button",name="Опубликовать изменения").click()
            page.locator("#settingsDialog").get_by_role("button",name="Закрыть").click()
            assert not page.locator(".report-draft").count()
            page.reload();page.wait_for_selector(".overview-evidence",timeout=90000);page.click("[data-view=programs]");page.wait_for_selector(".report-trend canvas")
            assert page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")=="400px"
            page.click("[data-view=users]")
            assert page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")=="420px"
            page.click("[data-view=programs]")
            page.locator(".report-layout-toggle").click()
            height=page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")
            resize=page.locator(".report-trend .report-resize-handle")
            resize.focus();resize.press("ArrowDown")
            assert page.locator(".report-trend canvas").evaluate("(e)=>parseInt(e.style.height)") == int(height[:-2])-20
            assert page.locator(".report-draft").is_visible()
            page.get_by_role("button",name="Отменить предпросмотр отчётов").click()
            assert page.locator(".report-trend canvas").evaluate("(e)=>e.style.height")==height
            page.locator(".report-layout-toggle").click()
            for view in ("programs","users","computers","analytics"):
                page.click(f"[data-view={view}]");assert page.locator(".report-matrix").first.is_visible()
            page.click("[data-view=editor]");page.wait_for_function("document.querySelector('#count').textContent==='6'")
            assert page.locator("#known").inner_text()=="5"
            assert "—" in page.locator("#rows").inner_text()
            page.locator("#rows tr").first.get_by_role("button",name="Детализация дня").click()
            assert page.locator("#count").inner_text()=="1"
            page.click("#drillBack");assert page.locator("#count").inner_text()=="6"
            choose_products()
            for cid in ("c7","c54","c90","c57"):
                page.select_option("#chartType",cid);page.click("#preview")
                assert page.locator("#chartText").inner_text().find("fixture-CAD-A")>=0
            choose_products("fixture-CAD-A")
            for cid in ("c64","c93","c100"):
                page.select_option("#chartType",cid);page.click("#preview")
                assert page.locator("#chartText").inner_text()
            page.select_option("#chartType","c1");page.click("#preview")
            page.select_option("#chartType","c5");page.fill("#xlabel","Fixture X");page.fill("#chartHeight","480");page.fill("#annotation","Fixture note");page.click("#publish")
            assert page.locator("#chart").evaluate("(e)=>e.style.height")=="480px"
            assert "Fixture note" in page.locator("#annotationText").inner_text()
            assert "2" in page.locator("#version").inner_text()
            page.reload();page.wait_for_selector(".report-trend canvas");page.click("[data-view=editor]");page.wait_for_function("document.querySelector('#chartType').value==='c5'")
            assert page.input_value("#xlabel")=="Fixture X"
            page.click("#rollback");assert page.input_value("#chartType")=="c1"
            page.select_option("#chartType","c17");page.click("#preview")
            assert page.locator("#matrix").is_visible()
            page.select_option("#channel","GUARD")
            for id in ["c2","c12","c13","c24","c39","c55","c86","c116","c10","c11","c15","c21","c40","c51","c52","c68","c73","c91","c97","c108","c111","c50","c78","c99","c102","c103","c119","c96","c109"]:
                page.select_option("#chartType",id)
                if id=="c119":page.fill("#cusumTarget","10")
                page.click("#preview")
                assert page.locator("#error").is_hidden(),id
                assert page.locator("#chart").is_visible(),id
                assert page.locator("#chartText").inner_text(),id
            page.fill("#bookmarkName","fixture bookmark");page.click("#saveBookmark")
            page.select_option("#chartType","c5");page.click("#preview");page.click("#loadBookmark")
            assert page.input_value("#chartType")=="c109"
            assert page.input_value("#cusumTarget")=="10"
            page.click("#deleteBookmark")
            page.set_input_files("#configFile",files={"name":"config.json","mimeType":"application/json","buffer":b'{"format":"dashspec.fixture.config","schemaVersion":1,"sourceVersion":99,"settings":{"chart":"c15"}}'})
            page.wait_for_function("document.querySelector('#chartType').value==='c15'")
            assert "Предпросмотр" in page.locator("#version").inner_text()
            page.select_option("#channel","POLL")
            page.click("[data-view=compare]");assert "Несопоставимо" in page.locator("#comparisonRows").inner_text()
            page.select_option("#channel","GUARD");page.select_option("#other","SESS-COUNT")
            assert "Сопоставимо" in page.locator("#comparisonRows").inner_text()
            page.click("[data-view=analytics]")
            page.click("#resetFilters")
            assert page.locator(".executive-grid").first.locator(".executive-card").count()==24
            page.click("#openSettings")
            kpi_config=page.locator("#settingsBody .executive-config")
            assert kpi_config.is_visible()
            kpi_config.locator("select").first.select_option("3")
            assert page.locator(".executive-grid").first.evaluate("(e)=>e.style.getPropertyValue('--kpi-columns')")=="3"
            kpi_config.locator("input[type=checkbox]").first.uncheck()
            assert page.locator(".executive-grid").first.locator(".executive-card").count()==23
            page.locator("#settingsBody").get_by_role("button",name="Опубликовать изменения").click()
            page.locator("#settingsDialog").get_by_role("button",name="Закрыть").click()
            page.click("[data-view=sources]")
            assert page.locator(".source-tabs button").count()==10
            assert page.locator(".source-table thead tr").first.locator("th").count()==20
            page.locator(".source-table input[aria-label='Фильтр: Продукт']").fill("AutoCAD")
            assert page.locator(".source-table tbody tr").count()>0
            assert all("AutoCAD" in x for x in page.locator(".source-table tbody tr").all_inner_texts())
            page.get_by_role("button",name="Сохранить вид таблицы").click()
            page.get_by_role("button",name="Сброс колонок и поиска").click()
            page.get_by_role("button",name="Загрузить сохранённый вид").click()
            assert page.locator(".source-table input[aria-label='Фильтр: Продукт']").input_value()=="AutoCAD"
            with page.expect_download() as download:
                page.get_by_role("button",name="CSV: все найденные строки").click()
            assert download.value.suggested_filename=="DashSpec_fixture_processes.csv"
            page.click("[data-view=utilityAnalytics]")
            assert page.locator(".source-chart").count()==7
            page.click("[data-view=utilitySources]")
            assert page.locator(".source-table thead tr").first.locator("th").count()==8
            page.click("#resetFilters")
            page.click("[data-view=catalog]");assert page.locator("#catalogRows tr").count()==119
            page.fill("#search","c14");page.locator("#catalogRows").get_by_role("button",name="Просмотр").click()
            assert page.locator("#catalogPreview").is_visible()
            assert page.locator("#catalogPreviewCanvas").is_visible()
            assert "Sunburst" in page.locator("#catalogPreviewTitle").inner_text()
            assert page.locator("#catalogPreviewText").inner_text()
            assert page.locator("#catalog").is_visible()
            page.fill("#catalogPreviewHeight","440");page.locator("#catalogPreviewHeight").press("Tab")
            assert page.locator("#catalogPreviewCanvas").evaluate("(e)=>e.style.height")=="440px"
            page.click("#catalogPreviewSaveStyle")
            page.click("#catalogPreviewClose");page.locator("#catalogRows button").click()
            assert page.input_value("#catalogPreviewHeight")=="440"
            page.click("#catalogPreviewResetStyle");assert page.input_value("#catalogPreviewHeight")=="300"
            page.click("#catalogPreviewClose");assert not page.locator("#catalogPreview").is_visible()
            page.fill("#search","c26");assert page.locator("#catalogRows tr").count()==1
            assert "Технический рендерер" in page.locator("#catalogRows").inner_text()
            page.locator("#catalogRows button").click();assert page.locator("#catalogPreviewCanvas").is_visible()
            assert not page.locator("#catalogPreviewDesigner").is_visible()
            page.check("#catalogPreviewShowValues");assert page.locator("#catalogPreviewValues table").is_visible()
            page.click("#catalogPreviewClose")
            page.select_option("#lang","en");assert "Technical renderer" in page.locator("#catalogRows").inner_text()
            page.set_viewport_size({"width":400,"height":800});page.click("[data-view=overview]")
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert not external,external
            assert not errors,errors
            browser.close();print("PASS: Chromium offline fixture UI smoke (filters, comparison, catalog, preview/publish/rollback, language, responsive)")
    finally:server.shutdown();server.server_close()
if __name__=="__main__":main()
