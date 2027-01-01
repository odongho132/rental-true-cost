# 🚗 Rental True Cost — 미국 렌터카 '진짜 총액' 계산기

단일 파일(`index.html`)로 동작하는 정적 사이트입니다. 외부 CDN·폰트·라이브러리 없이
GitHub Pages / Cloudflare Pages / Vercel 어디에나 그대로 올릴 수 있습니다.

- **라이브**: https://odongho132.github.io/rental-true-cost/
- **소스**: `index.html` (HTML + CSS + JS + 5개국어 사전 전부 포함)
- **검색 노출**: `robots.txt`(AI 크롤러 9종 명시 허용), `sitemap.xml`, `llms.txt`, Open Graph/Twitter 카드, `og.png`(1200×630), 정적 meta description, hreflang 6종(x-default + 5개 언어), JSON-LD `WebApplication`, 테마별 `theme-color`

## 기능

1. **5개국어 완전 지원** — English, 한국어, 中文(간체), Tiếng Việt, 日本語.
   언어 버튼, 첫 방문 시 브라우저 언어 자동 감지(기본 `en`), 선택은 localStorage 저장, 공유 링크의 `l` 파라미터가 우선.
2. **달력 날짜 입력** — 픽업일·반납일(`type="date"`)을 고르면 대여 일수가 자동 계산됩니다(1~30일, 잘못된 구간은 자동 보정 + 안내).
   기본값은 오늘 + 7일부터 5일간.
3. **주말·성수기 요금 자동 반영** — 금·토·일과 여름(6~8월)·추수감사절(11/20~30)·연말연시(12/18~1/3)에 날짜별 가중치를 적용해 평균 일일 요금을 계산하고, 화면에 `약 +N% · $X/일`로 표시합니다.
   체크를 끄거나 일일 요금을 직접 입력하면 그 값이 그대로 기준가가 됩니다.
4. **공항·지역 프리셋 9종** — 미국 평균, LAX, SFO, LAS, MCO, JFK, EWR, MIA, HNL.
   선택하면 **공항 양보회수비율 · 고객시설이용료(CFC) · 판매세 · 주(州) 렌터카세**가 실제 공개 요율로 바뀝니다.
5. **진짜 총액 계산** — 표시 기본 요금 → 카운터 예상 총액, 추가 금액·%, 13행 청구서 내역,
   보험(카드 CDW/미국 개인보험/없음), 영 드라이버(21~24)와 **합법 면제 루트**(AAA+Hertz/USAA/공무·군),
   추가 운전자 주별 무료 규정 안내, 통행료 3가지 모드.
6. **통행료 3모드** — 필요 없음 / **통행일만 후불**(Enterprise·Alamo·National $4.95/일, 최대 $34.65, 통행일 수 입력) /
   **주별 무제한 패스**(Hertz PlatePass 주별 요율: CA $15.99, FL $14.99, NV $11.99, NY $33.99 등).
7. **5가지 예약 경로 비교** — ①공항 직예약 ②시내 지점 픽업 ③멤버십(Costco Travel형) ④Turo ⑤할인코드·가격추적(AutoSlash형).
   최저가 자동 배지, 공항 직예약 대비 차액, 경로별 내역·CTA.
8. **견적 공유** — 모든 입력이 URL 쿼리(`p`, `pd`, `rd`, `r`, `k`, `a`, `w`, `i`, `t`, `td`, `x`, `dm`, `l`)로 복원됩니다.
   주소창은 항상 현재 견적과 동기화되고, `견적 요약 복사` / `링크 복사` 버튼으로 일행에게 바로 보낼 수 있습니다.
9. **실시간 가격 딥링크(정직한 구현)** — 렌터카 사이트의 실시간 가격 API는 파트너 승인 없이 쓸 수 없으므로
   **API를 흉내내지 않습니다.** 대신 선택한 **공항 코드 + 픽업일 + 반납일**이 그대로 들어간 검색 링크를 제공합니다.
   - Kayak: `https://www.kayak.com/cars/{IATA}/{YYYY-MM-DD}/{YYYY-MM-DD}` — 실제 페이지에서 LAX/날짜 반영 확인(2026-12-15).
   - Turo: `https://turo.com/us/en/search?country=US&searchType=city&location={도시, 주}&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` — 실제 페이지에서 도시/날짜 반영 확인(2026-12-15).
   - 화면에도 "이 페이지는 실시간 가격을 가져오지 않고 수수료만 추정합니다"라고 명시.
   - 링크 바로 아래에 **비제휴·무수수료 고지**(“Links open the booking site directly. We earn no commission from them, and the estimates do not depend on which link you use.”)를 5개국어로 상시 노출. `AFFILIATE_CONFIG`에 제휴 URL을 넣는 시점에는 제휴 고지 문안으로 교체 필요.
10. **카운터 업셀링 방어 대본 6개**(영어 원문 + 5개국어 뜻), **픽업 전 체크리스트 8개**, **절약 팁 12개**.
11. **계산 기준·출처·면책** 표(17행) — 표의 모든 칸이 **정적 HTML에 영어 기본값**으로 들어 있어 JS·크롤러 없이도 읽힙니다(언어 전환 시 JS가 덮어씀), 다크/라이트 모드, 모바일·데스크톱 반응형, 인쇄용 스타일.

## 실전 데이터 (2026년 12월 확인)

### 공항별 프리셋

| 프리셋 | 양보회수비 | CFC | 판매세 | 주 렌터카세 | 출처 요약 |
|---|---|---|---|---|---|
| 미국 평균 | 11.0% | $6.25/일 | 8.5% | — | 57개 공항 조사치의 중앙값 수준 |
| LAX | 11.11% | $9.00/일 (5일 상한) | 9.5% | — | LAWA 스케줄(2026년 $12 인상 승인, 적용 시점 미확정) |
| SFO | 11.11% | $10.00/계약 + 교통·시설이용료 $18/계약 | 8.75% | — | SFO 공항위원회 고시(CFC 2022, TFF FY26-27) |
| LAS | 10% | $5.50/일 | 8.375% | 12% (주 10% + 클라크 카운티 2%) | 네바다 과세국·클라크 카운티 |
| MCO | 11% | $9.00/일 (7일 상한) | 6.5% | $2.00/일 (FL 렌터카 surcharge) | Orlando/FL DOR |
| JFK | 14.29% | 없음(CFC 미부과) | 8.875% | 12% (6% 특별세 + 6% 보충세) | PANYNJ 스케줄·NY 세무국 |
| EWR | 14.29% | $8.04/일 | 6.625% | $5.00/일 (NJ Domestic Security Fee) | PANYNJ·NJ 과세국 |
| MIA | 10% | $5.35/일 | 7.0% | $2.00/일 | Miami-Dade 항공국·FL DOR |
| HNL | 11.11% | $4.50/일 | 4.712% (GET) | $8.00/일 (2027-01-01 시행) | HRS §261-7(h)·하와이 세무국 |

> CFC 상한은 계약 전체 기준입니다(예: LAX 5일, MCO 7일). SFO는 CFC와 별도로 교통·시설이용료를 계약당 정액 부과합니다.

### 통행료 프로그램 (2026년 12월 확인)

| 업체 | 프로그램 | 통행일당 수수료 | 상한 |
|---|---|---|---|
| Enterprise / Alamo / National | TollPass | $4.95 | $34.65/렌트 |
| Avis | e-Toll | $6.95 | $34.95/렌트 |
| Budget | e-Toll | $6.95 | $34.75/렌트 |
| Hertz / Dollar / Thrifty | PlatePass All-Inclusive | 주별 상이 (CA $15.99, FL $14.99, NV $11.99, NY $33.99, NJ $32.99) | 주별 |

- **우회 절약**: ① 본인 E-ZPass/SunPass를 계정에 렌터카 번호판으로 등록하고 차량 트랜스폰더 상자는 닫아 두기,
  ② 통행일이 1~3일이면 일일 무제한 패스보다 후불(통행일 과금)이 훨씬 저렴, ③ 현금/직접 납부 가능한 노선 확인,
  ④ 유료도로 회피. 통행료 자체는 "현금 최고 요율"로 청구되는 점 유의.

### 만 25세 미만 · 추가 운전자

| 항목 | 내용 |
|---|---|
| 업체별 할증 | Enterprise/Alamo/National 약 $25/일, Avis/Budget $27/일, Hertz 금액 비공개(렌트당 1회 부과) |
| Hertz + AAA | 만 20~24세 AAA 회원 할증 면제(AAA CDP 필요), AAA 추가 운전자 최대 4명 무료, 기본료 최대 20% 할인 |
| USAA | Hertz/Avis/Budget 만 18~24세, Enterprise/Alamo/National 만 21~24세 면제(대상 회원) |
| 공무·군 | 공식 출장(orders) 시 면제 또는 별도 요율 |
| 캘리포니아 | 배우자·자녀·형제·부모·조부모·직장 동료 추가 운전자 무료(민법 1939.19) |
| 뉴욕 | 추가 운전자 1일 $5 상한(GBL 396-z), 배우자·동거인 무료 |
| 기타 | Alamo·Avis·Budget·Enterprise·National은 배우자/동거인 무료 정책, Hertz는 CA·IA 출발 또는 Gold Plus 회원 무료, Nevada $11~$19.99/일 |

### 출처

- CarPriceRadar — Airport car rental fee index 2026 (57 airports) · https://carpriceradar.com/car-rental-fee-index
- DWU Consulting — Customer Facility Charges at U.S. airports · https://dwuconsulting.com/info/data/cfc
- Rental Car Fee Check — Airport car rental fees · https://rentalcarfeecheck.com/en/airport-car-rental-fees/
- Tax Foundation — Renting a car? Half your bill may be taxes and fees (2026-05) · https://taxfoundation.org/blog/rental-car-taxes-fees/
- New York State — Sales tax rates, additional taxes and fees(승용차 12% 특별·보충세) · https://www.tax.ny.gov/pubs_and_bulls/tg_bulletins/st/sales_tax_rates_additional_sales_taxes_and_fees.htm
- Florida Statutes 212.0606(렌터카 $2/일 surcharge) · https://flsenate.gov/Laws/Statutes/2026/212.0606
- Hawaiʻi — 렌터카 $8.00/일 surcharge·CFC $4.50/일·GET 4.712% · https://honesthawaii.com/car-rental
- California Civil Code 1939.19 · https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1939.19.
- AAA — Hertz member benefits · https://www.aaa.com/aaa/common/travel/car/Hertz/HertzAAAMemberBenefits.html
- Enterprise Holdings — TollPass program overview (FY2026) · https://www.enterprise.com/content/dam/e-links/TollPass-fy26.pdf
- PlatePass(Hertz/Dollar/Thrifty) 주별 요율 · https://options.platepass.com/

## 수익화 설정 (`AFFILIATE_CONFIG`)

`index.html`의 `<script>` 맨 위에 있습니다. 빈 문자열에 URL만 넣으면 해당 CTA가
자동으로 제휴 링크(`target="_blank" rel="sponsored noopener noreferrer"`, UTM 자동 부착)로 바뀝니다.
실시간 가격 딥링크(Kayak/Turo)는 제휴 링크와 분리되어 있어, 제휴 승인 전에도 정상 동작합니다.

```js
const AFFILIATE_CONFIG = {
  discoverCars: "",   // DiscoverCars 제휴 URL
  rentalCars: "",     // Rentalcars.com 제휴 URL
  turo: "",           // Turo 추천/제휴 URL
  gumroad: "",        // Gumroad 가이드 상품 URL
  pathPartner: { airport: "rentalCars", city: "discoverCars", membership: "rentalCars", turo: "turo", discount: "discoverCars" },
  utm: { source: "rental_true_cost", medium: "affiliate" }
};
```

### 렌트카 제휴 프로그램 실무 메모 (2026-12 확인)

- **DiscoverCars** — 자체 프로그램 + Travelpayouts·Admitad·CJ·ShareASale에 동시 입점.
  수수료: 렌터카 이익의 70% + Full Coverage 수익의 30%, 예시 기준 예약당 약 $20. **쿠키 365일**(재예약도 인정).
  https://www.discovercars.com/affiliate
- **Travelpayouts** — 2026-04-27부터 프로젝트를 만들면 관련 프로그램이 자동 연결되고, 일부만 심사.
  심사 통과가 어려운 흔한 이유: 여행 콘텐츠 부족, 대상 시장 불일치, **월 활성 사용자 1,000명 미만**(웹사이트 기준),
  소유 확인 실패. 사이트에는 About/개인정보 처리방침/제휴 고지가 있어야 하고, 신청서에는 "어떤 페이지에서 어떤 링크를 쓸지"를 구체적으로 적습니다.
- **승인 전에 할 일** — ① 실제로 쓸모 있는 페이지 1개를 완성(이 사이트가 그 역할), ② About·Privacy·Affiliate disclosure 페이지 추가,
  ③ 제휴 링크에 `utm_source`/`utm_campaign` 부착(이미 코드에 내장), ④ 링크 클릭→예약까지 직접 테스트(가짜 예약 금지),
  ⑤ 결제 정보·세금 정보를 승인 직후 등록해야 정산됩니다.
- **전환을 높이는 배치** — 계산기 결과 옆(가격 비교 직후) + 경로 카드 CTA + 상단 딥링크. 본문 상단에 "제휴 링크 포함" 고지.
- **정직성 원칙** — 실시간 API가 없는 상태에서 "실시간 최저가"라고 쓰지 않습니다. 딥링크는 "파트너 사이트에서 이 날짜로 직접 확인"이라고만 표기.

## 계산 가정

| 항목 | 가정 |
|---|---|
| 공항 양보회수비 | 지역 프리셋(10~14.29%) × 대여료 소계 |
| CFC | 지역 프리셋($0~$9.00/일, 일부 5~7일 상한, SFO는 계약당 $10) |
| 공항 정액 | SFO 교통·시설이용료 $18/계약 |
| 판매세 | 지역 프리셋(4.712~9.5%) × 대여료 소계 |
| 주 렌터카세 | NV 12%, NY 12%, FL $2/일, HI $8.00/일, NJ $5/일 |
| 차량 등록비(VLF) / 에너지 수수료 | $2.00/일 / $1.00/일 |
| 주말·성수기 | 일~일 1.08, 금·토 1.12, 목 1.04 / 여름 1.15, 추수감사절 1.18, 연말 1.20 (곱연산 평균) |
| 영 드라이버 | $27/일 (AAA+Hertz·USAA·공무 출장은 $0; AAA는 추가 운전자 1인 무료) |
| 추가 운전자 | $14/일/인 (멤버십 1인 무료, Turo 무료) |
| LDW / SLI | $20.00/일 / $12.00/일 |
| 통행료 | 후불 $4.95/통행일(최대 $34.65) 또는 주별 무제한 패스 |
| 공항↔시내 왕복 | $35 (시내 픽업 경로) |
| 멤버십(코스트코형) | 기본료 × 0.88 + 추가 운전자 1인 무료 |
| 할인코드·추적(AutoSlash형) | 기본료 × 0.87 |
| Turo | 기본료 × 0.95 + 이용료 15% + 공항비 $35, 보호 플랜 무보험 25% / 카드 CDW 15% / 개인보험 0% |

실제 요금은 업체·공항·주·차량 등급·예약 시점에 따라 크게 다릅니다. 결과는 추정치입니다.

## 테스트

```bash
# Node + jsdom 필요 (개발 환경에는 /workspace/.tools 에 설치되어 있음)
/workspace/.tools/node/bin/node products/rental-true-cost/tests/run-tests.mjs
```

검증 항목(총 530개 체크):
- 5개국어 사전 243키 완전성·플레이스홀더 일치·미사용 키 없음·영어 원문 유지
- 브라우저 언어 자동 감지, 저장값·URL `l` 파라미터 우선순위
- 지역 프리셋 9종의 공항세·CFC 상한·SFO 정액·주 렌터카세 수기 검산값과 5개 경로 총액
- 날짜 구간→일수 계산(1~30일 보정), 주말·성수기 가중치, 수동 요율
- 통행료 3모드(후불 상한), 영 드라이버 면제 루트, Turo 모델
- 1,944개(9 프리셋 × 입력) 조합 불변성 검사
- UI 상호작용, 날짜 보정 경고, 프리셋 전환, 공유 URL·요약 복사, Kayak/Turo 딥링크 형식
- 언어 전환 시 정적·동적 텍스트 일치, 플레이스홀더 누출 없음
- 통행료 힌트(주별 패스 요율·무료도로 지역)
- 제휴 CTA 빈 상태 토스트 → URL 설정 시 링크·UTM·`rel=sponsored`
- 테마, 체크리스트, 접근성, 단일 파일, SEO(canonical·hreflang·정적 description·OG·Twitter·JSON-LD)·robots.txt·sitemap.xml·llms.txt(요약·Limits·교차 링크·언어판 링크, 가정표 행 수·출처 개수 일치)
- `AFFILIATE_CONFIG` 기본값 청결성(빈 URL·pathPartner 유효성·UTM)·모바일 16px 날짜 입력·버튼 대비(WCAG AA) 가드
- **정적 HTML 기본값**: JS 없이 파싱해도 가정표 17행·34칸과 비제휴 고지가 비어 있지 않고 영어 기본값과 일치, 5개국어 전환 시 셀·고지·딥링크 aria 라벨이 모두 번역되는지, 비제휴 상태에서 링크를 제휴사(partner/affiliate)로 부르지 않는지, JS 이전 정적 문구가 사전 값과 어긋나지 않는지

## 배포

### GitHub Pages (현재 적용됨)
`odongho132/rental-true-cost` `main` 브랜치 루트를 그대로 서빙합니다. 푸시 후 1~3분 내 반영:
```bash
gh api repos/odongho132/rental-true-cost/pages
```

### Cloudflare Pages / Vercel (대안)
- Cloudflare Pages: Workers & Pages → Create → Pages → Upload assets 로 폴더 업로드.
- Vercel: 이 폴더를 Import(프레임워크 없음, 빌드 명령 없음, 출력 디렉터리 `.`).

## 다음 단계 메모

- 제휴 가입 후 `AFFILIATE_CONFIG`에 URL을 채우고 재배포하면 수익화 CTA가 활성화됩니다.
- DiscoverCars 승인 시 `liveLinks`에 제휴 딥링크를 추가할 수 있습니다(현재는 무제휴 Kayak/Turo 링크).
- Gumroad 가이드(PDF) 상품을 만들면 `gumroad` 링크에 연결하세요.
- Search Console·Bing Webmaster에 `sitemap.xml`을 제출하고, 방문 통계(Cloudflare Web Analytics 등)를 붙이면
  제휴 심사에 필요한 트래픽 근거를 만들 수 있습니다.
