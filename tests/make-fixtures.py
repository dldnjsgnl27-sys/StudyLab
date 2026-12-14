# 시험용 Word(.docx) 만들기 — python3 tests/make-fixtures.py (결과는 tests/fixtures/ 에)
#   mcq.docx  : 문제 2개 (두 번째는 정답 없음 → 검토 필요) · 탭 위치 설정·표 칸·줄바꿈 섞음
#   bulk.docx : 해석·해설 일괄 가져오기 (단어 사이 탭)
import os, zipfile

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
def p(*runs, tabs=False):
    ppr = '<w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr>' if tabs else ''
    return '<w:p>' + ppr + ''.join(runs) + '</w:p>'
def r(t): return '<w:r><w:t xml:space="preserve">' + t + '</w:t></w:r>'
TAB = '<w:r><w:tab/></w:r>'
BR = '<w:r><w:br/></w:r>'

def doc(body):
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<w:document {W}><w:body>{body}<w:sectPr/></w:body></w:document>')

mcq = doc(''.join([
    p(r('T2-1. '), r('MCQ-04752'), tabs=True),
    p(r('Which form does a C corporation file &amp; when?')),
    p(r('A. Form '), r('1040')),
    p(r('B. Form 1065')),
    p(r('C. Form 1120')),
    p(r('D. Form 1120-S')),
    p(r('정답: C')),
    p(),
    '<w:tbl><w:tr><w:tc>' + p(r('표 안의 글')) + '</w:tc></w:tr></w:tbl>',
    p(r('T2-2')),
    p(r('Line one'), BR, r('line two')),
    p(r('A. one')), p(r('B. two')), p(r('C. three')), p(r('D. four')),
]))
bulk = doc(''.join([
    p(r('T2-1')),
    p(r('전체해석: C 법인은 1120을 낸다')),
    p(r('암기단어:')),
    p(r('authoritative'), TAB, r('권위 있는')),
    p(r('해설: 1120이 법인 신고서')),
    p(r('2번')),
    p(r('숫자만 쓴 번호의 해설')),
]))

CT = ('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
os.makedirs(out, exist_ok=True)
for name, xml in (('mcq.docx', mcq), ('bulk.docx', bulk)):
    with zipfile.ZipFile(os.path.join(out, name), 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', CT)
        z.writestr('word/document.xml', xml)
print('ok')
