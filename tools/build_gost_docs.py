"""Build editable Word sources for the four proposed DashSpec technical documents.

Authoring-only dependency python-docx; not a runtime dependency. Convert to
Word 97-2003 DOC using trusted local LibreOffice, and visually review.
"""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import re
from docx import Document
from docx.shared import Mm,Pt,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT=Path(__file__).resolve().parents[1]
TECH=ROOT/"docs/technical"
SPECS=[
 ("DS_01_Technical_Specification","ДС.01","Техническое задание","01_TZ_SUPPLEMENT.md"),
 ("DS_02_Architecture_and_Security","ДС.02","Технический проект. Описание программы и информационная безопасность","02_ARCHITECTURE.md"),
 ("DS_03_Operations_Manual","ДС.03","Руководство по установке, администрированию и работе оператора","03_OPERATIONS.md"),
 ("DS_04_Test_Program_and_Methodology","ДС.04","Программа и методика испытаний опытно-промышленной эксплуатации","04_PMI.md"),
]

def clean(s):
    # Preserve requirement text and link destinations, remove Markdown markup only.
    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)",r"\1 (\2)",s).replace("**","").replace("`","").strip()

def style(doc):
    sec=doc.sections[0]
    sec.page_width=Mm(210); sec.page_height=Mm(297)
    sec.left_margin=Mm(25);sec.right_margin=Mm(15);sec.top_margin=Mm(20);sec.bottom_margin=Mm(20)
    sec.header_distance=Mm(8);sec.footer_distance=Mm(9)
    for name in ["Normal","Title","Subtitle","Heading 1","Heading 2","Heading 3","List Bullet","List Number","Caption","Header","Footer"]:
        st=doc.styles[name];st.font.name="Times New Roman";st.font.size=Pt(12);st.font.color.rgb=RGBColor(0,0,0)
        fonts=st.element.get_or_add_rPr().rFonts
        for attr in ("asciiTheme","hAnsiTheme","eastAsiaTheme","cstheme"):
            fonts.attrib.pop(qn("w:"+attr),None)
        fonts.set(qn("w:eastAsia"),"Times New Roman");fonts.set(qn("w:cs"),"Times New Roman")
    normal=doc.styles["Normal"].paragraph_format
    normal.line_spacing=1.1;normal.space_after=Pt(5);normal.widow_control=True
    for n,size in [(1,15),(2,13),(3,12)]:
        st=doc.styles[f"Heading {n}"];st.font.size=Pt(size);st.font.bold=True
        st.paragraph_format.space_before=Pt(10);st.paragraph_format.space_after=Pt(5);st.paragraph_format.keep_with_next=True
    doc.styles["Title"].font.size=Pt(19);doc.styles["Title"].font.bold=True
    for border in doc.styles["Title"].element.xpath("./w:pPr/w:pBdr/w:bottom"):border.set(qn("w:val"),"nil")
    sec.different_first_page_header_footer=True

def header_footer(doc,code):
    sec=doc.sections[0]
    h=sec.header.paragraphs[0];h.alignment=WD_ALIGN_PARAGRAPH.CENTER
    h.add_run(code+"     DashSpec     Проект для согласования").font.size=Pt(9)
    f=sec.footer.paragraphs[0];f.alignment=WD_ALIGN_PARAGRAPH.CENTER
    field=OxmlElement("w:fldSimple");field.set(qn("w:instr"),"PAGE");f._p.append(field)
    doc.core_properties.author="DashSpec"
    doc.core_properties.created=datetime(2026,12,28,tzinfo=timezone.utc)
    doc.core_properties.modified=datetime(2026,12,28,tzinfo=timezone.utc)
    doc.core_properties.comments="Рабочий проект документации ОПЭ"
    doc.core_properties.subject="Проект документации ОПЭ"
    doc.core_properties.keywords="DashSpec, ОПЭ, SQL Server, проект"

def cover(doc,code,title,content):
    p=doc.add_paragraph("ПРОЕКТ ДЛЯ СОГЛАСОВАНИЯ");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(22)
    p=doc.add_paragraph("СОГЛАСОВАНО                                          УТВЕРЖДАЮ")
    p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph("Представитель заказчика                              Руководитель организации");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(44)
    p=doc.add_paragraph("___________________________           ___________________________");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph("Подпись, Ф. И. О., дата                                   Подпись, Ф. И. О., дата");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(36)
    p=doc.add_paragraph("DashSpec",style="Title");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph("CAD Software Intelligence Professional Enterprise");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph(title,style="Title");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph(code+"   Редакция 0.1");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(20)
    p=doc.add_paragraph("Объект: кандидат ОПЭ, единый PR № 2");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p=doc.add_paragraph("28 декабря 2026 г.");p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    doc.add_page_break()
    doc.add_heading("Аннотация и содержание",1)
    doc.add_paragraph("Документ входит в комплект ОПЭ DashSpec. Обозначения и состав предложены для согласования; подписанное утверждение, проверка локальных нормативов и промышленная приемка ещё не выполнены. Действующая BI не изменяется.")
    for line in content.splitlines():
        if line.startswith("# "): doc.add_paragraph(clean(line[2:]))
    if code=="ДС.01":
        doc.add_paragraph("Приложение А. Полный текст ранее разработанного технического задания")
        doc.add_paragraph("Приложение Б. Реестр 27 модулей")
    doc.add_page_break()

def table(doc,lines):
    rows=[[clean(c) for c in l.strip().strip("|").split("|")] for l in lines]
    if len(rows)<2:return
    n=len(rows[0])
    data=[rows[0]]+[r for r in rows[1:] if not all(re.fullmatch(r"[-: ]+",x or "-") for x in r)]
    if n==2: widths=[0.25,0.75]
    elif n==3: widths=[0.18,0.43,0.39]
    elif n==4: widths=[0.16,0.28,0.28,0.28]
    elif n==5: widths=[0.09,0.36,0.11,0.25,0.19]
    else: widths=[1/n]*n
    t=doc.add_table(rows=0,cols=n);t.style="Table Grid";t.autofit=False
    for col,width in zip(t.columns,widths):col.width=Mm(170*width)
    for idx,r in enumerate(data):
        if len(r)>n:r=r[:n-1]+[" | ".join(r[n-1:])]
        r=r+[""]*(n-len(r))
        row=t.add_row()
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        for j,(cell,value) in enumerate(zip(row.cells,r)):
            cell.width=Mm(170*widths[j])
            p=cell.paragraphs[0];p.paragraph_format.space_after=Pt(3);p.paragraph_format.space_before=Pt(2);p.paragraph_format.line_spacing=1.0
            run=p.add_run(value);run.font.size=Pt(10.5);run.bold=idx==0
            if idx==0:
                shade=OxmlElement("w:shd");shade.set(qn("w:fill"),"E7E7E7");cell._tc.get_or_add_tcPr().append(shade)
        if idx==0:
            row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
            for c in row.cells:
                for p in c.paragraphs:p.paragraph_format.keep_with_next=True
    doc.add_paragraph().paragraph_format.space_after=Pt(0)

def architecture_diagram(doc):
    t=doc.add_table(rows=4,cols=3);t.style="Table Grid";t.autofit=False
    for col,w in zip(t.columns,[56,58,56]):col.width=Mm(w)
    items=[
      ["SQL Server — ПО","SQL Server — утилиты","Лицензионные каналы (после согласования)"],
      ["Существующая BI\n(независимая работа)","→ Read-only адаптеры DashSpec ←","Согласованные проекции\nбез записи в источники"],
      ["","↓ Нормализация, сверка, агрегаты ↓",""],
      ["","Собственная БД DashSpec\n(проект) → API → отчёты","Справка и локальный интерфейс"]
    ]
    for i,row in enumerate(t.rows):
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        for j,cell in enumerate(row.cells):
            cell.width=Mm([56,58,56][j]);p=cell.paragraphs[0];p.alignment=WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before=Pt(4);p.paragraph_format.space_after=Pt(4);p.paragraph_format.keep_with_next=i<3
            r=p.add_run(items[i][j]);r.font.size=Pt(10.5);r.bold=i==0 or (i==1 and j==1)
            if i==0 or (i==1 and j==1):
                sh=OxmlElement("w:shd");sh.set(qn("w:fill"),"E7E7E7");cell._tc.get_or_add_tcPr().append(sh)
    doc.add_paragraph("Рисунок 1. Целевая функциональная схема; реальные адаптеры и собственная БД подлежат согласованию.",style="Caption")

def parse(doc,source,base=1):
    lines=source.splitlines();i=0;code=False
    while i<len(lines):
        l=lines[i].strip()
        if l.startswith("```"):code=not code;i+=1;continue
        if not l:i+=1;continue
        if not code and l.startswith("|"):
            group=[]
            while i<len(lines) and lines[i].strip().startswith("|"):
                group.append(lines[i].strip());i+=1
            table(doc,group);continue
        if code:
            p=doc.add_paragraph(l);p.paragraph_format.left_indent=Mm(5);p.paragraph_format.space_after=Pt(1)
            for r in p.runs:r.font.size=Pt(10.5)
        elif re.match(r"^#{1,6} ",l):
            marks,text=l.split(" ",1);doc.add_heading(clean(text),min(3,len(marks)+base-1))
            if text=="2. Архитектура и границы доверия":architecture_diagram(doc)
        elif l.startswith("- "):
            doc.add_paragraph(clean(l[2:]),style="List Bullet")
        else:
            doc.add_paragraph(clean(l))
        i+=1

def build(out):
    out.mkdir(parents=True,exist_ok=True)
    for stem,code,title,src in SPECS:
        content=(TECH/src).read_text(encoding="utf-8")
        doc=Document();style(doc);header_footer(doc,code);cover(doc,code,title,content);parse(doc,content)
        if code=="ДС.01":
            doc.add_page_break();doc.add_heading("Приложение А. Полный ранее разработанный текст ТЗ",1)
            doc.add_paragraph("Источник: docs/REQUIREMENTS.md, редакция 2.0 и последующие дополнения. Текст прежних требований сохранён; при конфликте применяется явно указанное уточнение OPE-06. Текст является проектом, не актом утверждения.")
            parse(doc,(ROOT/"docs/REQUIREMENTS.md").read_text(encoding="utf-8"),base=2)
            doc.add_page_break();doc.add_heading("Приложение Б. Реестр 27 модулей",1)
            parse(doc,(ROOT/"docs/MODULES.md").read_text(encoding="utf-8"),base=2)
        doc.add_heading("Лист регистрации изменений",1)
        table(doc,["| Редакция | Дата | Изменение | Утверждение |","|---|---|---|---|","| 0.1 | 28.12.2026 | Проект комплекта ОПЭ | Не утверждён |"])
        doc.save(out/(stem+".docx"))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--output",type=Path,required=True);a=p.parse_args();build(a.output)
