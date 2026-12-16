# 🚗 Rental True Cost — 미국 렌터카 '진짜 총액' 비교 MVP

단일 파일(`index.html`)로 동작하는 정적 사이트입니다. 외부 CDN·폰트·라이브러리 없이
GitHub Pages / Cloudflare Pages / Vercel 어디에나 그대로 올릴 수 있습니다.

- **라이브**: https://odongho132.github.io/rental-true-cost/
- **소스**: `index.html` (HTML + CSS + JS + 5개국어 사전 전부 포함, 약 124KB)

## 기능

1. **5개국어 완전 지원** — English, 한국어, 中文(간체), Tiếng Việt, 日本語.
   상단 언어 전환 버튼, 첫 방문 시 브라우저 언어 자동 감지(기본 `en`), 선택은 localStorage에 저장.
2. **진짜 총액 계산**
   - 입력: 대여 일수(1~30), 기본 일일 요금, 픽업 유형(공항/시내), 운전자 나이(25+/21~24), 보험 상태(카드 CDW/미국 개인 보험/없음), 유료도로 패스, 추가 운전자(0~2)
   - 결과: 표시 기본 요금 → 실제 카운터 예상 총액, 추가 금액·%, 12행 청구서 내역, 비율 막대
3. **5가지 예약 경로 비교** — ①공항 직예약 ②시내 지점 픽업 ③멤버십(Costco Travel형) ④Turo ⑤할인코드·가격추적(AutoSlash형). 최저가 자동 배지, 공항 직예약 대비 차액, 경로별 내역·CTA.
4. **카운터 업셀링 방어 대본 6개** — 영어 원문 + 현재 언어 뜻 + 다른 4개 언어 뜻 펼쳐보기, 전체 영어 대본 복사 버튼.
5. **픽업 전 체크리스트 8개**(진행률 저장) + **절약 팁 8개**.
6. **계산 기준·면책 조항** — 평균 요율 가정 표, 출처 링크, 명확한 면책 문구.
7. **다크/라이트 모드**, 모바일·데스크톱 반응형, 인쇄용 스타일.

## 수익화 설정 (`AFFILIATE_CONFIG`)

`index.html`의 `<script>` 맨 위에 있습니다. 빈 문자열에 URL만 넣으면 해당 CTA가
자동으로 제휴 링크(`target="_blank" rel="sponsored noopener noreferrer"`, UTM 자동 부착)로 바뀝니다.

```js
const AFFILIATE_CONFIG = {
  discoverCars: "",   // DiscoverCars 제휴 URL
  rentalCars: "",     // Rentalcars.com 제휴 URL
  turo: "",           // Turo 추천/제휴 URL
  gumroad: "",        // Gumroad 가이드 상품 URL
  pathPartner: {      // 경로별 CTA에 붙일 파트너
    airport: "rentalCars",
    city: "discoverCars",
    membership: "rentalCars",
    turo: "turo",
    discount: "discoverCars"
  },
  utm: { source: "rental_true_cost", medium: "affiliate" }
};
```

링크가 비어 있으면 CTA는 "제휴 링크 준비 중" 안내 버튼으로 표시되고, 클릭 시 안내 토스트가 뜹니다.

## 계산 가정 (2026-12 공개 자료 평균, 반올림)

| 항목 | 가정 |
|---|---|
| 공항 양보회수비 | 대여료 소계의 10.5% (공항만) |
| 고객시설이용료(CFC) | $7.00/일 (공항만) |
| 판매세 | 대여료 소계의 8.5% |
| 차량 등록비(VLF) / 에너지 수수료 | $2.00/일 / $1.00/일 |
| 영 드라이버 할증(21~24) | $27.00/일 (Turo $20/일) |
| 추가 운전자 | $14.00/일/인 (멤버십 1인 무료, Turo 무료) |
| LDW / SLI | $20.00/일 / $12.00/일 (보험 상태에 따라) |
| 통행료 일일 패스 | $12.99/일 (Turo 정산 $15 정액) |
| 공항↔시내 왕복 이동비 | $35 (시내 픽업 경로에만) |
| 멤버십(코스트코형) | 기본료 × 0.88 + 추가 운전자 1인 무료 |
| 할인코드·추적(AutoSlash형) | 기본료 × 0.87 |
| Turo | 기본료 × 0.95 + 이용료 15% + 공항비 $35, 보호 플랜 무보험 25% / 카드 CDW 15% / 개인보험 0% |

실제 요금은 업체·공항·주(州)·차량 등급·예약 시점에 따라 크게 다르며, 결과는 추정치입니다.
자세한 출처는 페이지 하단 "계산 기준과 한계"에 링크되어 있습니다.

## 테스트

```bash
# Node + jsdom 필요 (개발 환경에는 /workspace/.tools 에 설치되어 있음)
/workspace/.tools/node/bin/node products/rental-true-cost/tests/run-tests.mjs
```

검증 항목(총 347개 체크):
- 5개국어 사전 187키 완전성·플레이스홀더 일치·미사용 키 없음·영어 원문 유지
- 브라우저 언어 자동 감지(ko/zh/vi/ja/기타→en, 우선순위 언어, 저장값 우선)
- 계산 모델 수기 검산값 + 864개 입력 조합 불변성 검사(합계 일치, 최저가, 보험·나이·통행료 규칙)
- UI 상호작용(입력, 라디오, 클램프, 초기화, 지갑 저장, 도시 픽업 메모)
- 언어 전환 시 정적·동적 텍스트 전부 일치, 플레이스홀더 누출 없음
- 제휴 CTA 빈 상태 토스트 → URL 설정 시 링크·UTM·`rel=sponsored` 확인
- 테마, 체크리스트, 복사 버튼, 접근성 기본, 외부 리소스 0건 확인

## 무료 배포

### GitHub Pages (현재 적용됨)
```bash
gh api -X POST repos/odongho132/rental-true-cost/pages \
  -f 'source[branch]=main' -f 'source[path]=/'
```
퍼블리시 후 1~3분 내 `https://odongho132.github.io/rental-true-cost/` 활성화.

### Cloudflare Pages / Vercel (대안)
- Cloudflare Pages: 대시보드 → Workers & Pages → Create → Pages → "Upload assets"로 `products/rental-true-cost` 폴더(또는 index.html) 업로드 → 배포.
- Vercel: `vercel --prod` (또는 대시보드에서 이 폴더를 프로젝트로 Import). 프레임워크 없음(Other), 빌드 명령 없음, 출력 디렉터리 `.`.

## 다음 단계 메모

- 제휴 가입 후 `AFFILIATE_CONFIG`에 URL을 채우고 재배포하면 수익화 CTA가 활성화됩니다.
- Gumroad 가이드(PDF) 상품을 만들면 `gumroad` 링크에 연결하세요.
- 검색 유입을 위해 도메인 연결·Google Search Console 등록을 고려할 수 있습니다.
