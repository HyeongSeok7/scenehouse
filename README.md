# 씬하우스 · Scene House

씬하우스는 48석 소극장의 공연 탐색, 지정석 예매, 대기자 배정과 현장 입장을 연결하는 포트폴리오 서비스입니다. 관객용 웹과 운영자 스튜디오가 같은 예매 데이터를 사용합니다. 공연과 극장은 시연을 위해 구성했습니다. 예매에는 현장 결제 금액이 표시됩니다.

## 실행하기

Docker Engine과 Docker Compose가 실행 중인 환경에서 프로젝트 루트에서 실행합니다.

```sh
docker compose up --build
```

[관객용 웹](http://127.0.0.1:3000)과 [운영자 스튜디오](http://127.0.0.1:3000/studio)는 localhost에서 열립니다. Compose 환경에는 관객·운영자 체험 모드와 시연 공연이 기본으로 들어 있습니다. 기록은 `scenehouse-data` 볼륨에 남습니다.

Docker 없이 개발하려면 Java 21·Maven 3.9+와 Node.js 24를 사용합니다. 기본 로컬 프로필의 H2 데이터는 서버를 다시 시작하면 초기화됩니다.

```sh
# 터미널 1 · 프로젝트 루트
mvn -f backend/pom.xml spring-boot:run -Dspring-boot.run.profiles=local

# 터미널 2 · 프로젝트 루트
cd frontend
npm ci
npm run dev
```

로컬 프로필에서도 `LOCAL_DATABASE_URL`, `LOCAL_DATABASE_USER`, `LOCAL_DATABASE_PASSWORD`를 설정하면 PostgreSQL에 연결됩니다. 실행 중인 API 주소를 변경할 때는 프론트엔드 빌드와 실행에 동일한 `API_ORIGIN`을 지정합니다.

## 시연할 흐름

1. **관객**으로 공연을 고르고 회차에서 원하는 좌석을 눌러 예매합니다. 내 티켓에서 예매 번호와 좌석을 확인합니다.
2. **다른 브라우저 프로필 또는 시크릿 창**에서 관객 체험을 시작합니다. `마지막 신호`의 두 번째 회차에는 처음 한 자리만 남습니다. 두 세션에서 같은 좌석에 예매를 시도하면 DB에서 한 건만 확정됩니다.
3. 매진된 회차에서 다른 관객이 대기를 신청합니다. 앞선 관객이 예약을 취소하면 대기자가 내 티켓에서 좌석을 확인하고 기한 내 확정할 수 있습니다.
4. 운영자 스튜디오에서 공연·회차를 등록하거나 판매 상태를 바꿉니다. 예약 번호로 정확한 티켓을 찾아 체크인하고, 이력에서 처리 내용을 확인합니다.

서버는 회차 등록 시 공연장 일정 중복을 검증합니다. 시연 회차는 새 DB에 최초 실행할 때 서울 시간 기준으로 편성됩니다. 기존 DB의 프로그램과 회차는 운영자 스튜디오에서 관리할 수 있습니다.

## 설계와 검증

- **예약 정합성**을 위해 좌석 배정의 회차·좌석 키를 DB 기본키로 관리합니다. 예약·취소·대기자 배정은 회차 행 잠금을 잡고 같은 트랜잭션에서 처리합니다. 멱등 키는 관객별로 고유하며, 예약을 재전송할 때 최초 결과를 찾습니다.
- **인증과 권한**은 Spring Security의 서버 세션, BCrypt 비밀번호, `HttpOnly`·`SameSite` 쿠키, CSRF 토큰으로 관리합니다. HTTPS 배포는 `Secure` 쿠키를 사용합니다. 관객은 본인 예약에만 접근할 수 있고 운영자 API는 서버에서 역할을 검사합니다. 로그인과 가입 요청에는 제한을 적용합니다. 프론트의 HTML은 요청별 스크립트 nonce와 CSP를 사용합니다.
- **조회와 화면 로딩**은 카탈로그의 회차 집계 및 인덱스, 운영자 조회 건수 제한, 요청 시 필요한 이미지 크기를 제공하는 `next/image`, 로컬 WebP로 관리합니다. 공개 페이지도 CSP nonce를 발급하기 위해 요청 시 렌더링합니다. 예약·좌석 조회에는 최신 상태를 사용합니다.
- **운영 이력**은 상태를 바꾸는 작업과 함께 기록합니다. 외부 알림은 연동하지 않았으며 대기자 제안은 내 티켓에서 확인합니다. 애플리케이션 세션과 요청 제한은 단일 API 인스턴스의 메모리를 사용하므로 재시작 시 다시 로그인해야 합니다.

```sh
mvn -f backend/pom.xml verify
cd frontend
npm run build
npm run typecheck
```

Compose를 띄운 뒤 루트에서 `node scripts/verify-flow.mjs http://127.0.0.1:3000`을 실행하면 프록시를 거쳐 익명·관객·운영자 권한, CSRF, 동시에 한 자리 예매, 재전송, 다른 관객의 취소 거부, 좌석 반환과 감사 이력을 확인합니다. 이 스크립트는 폐기 가능한 로컬 데모 데이터에 시연 기록을 남깁니다. 상세 요청은 [API 계약](API.md)에서 확인할 수 있습니다.

## Render 구성

[`render.yaml`](render.yaml)은 싱가포르 리전에서 Next.js 웹 서비스, Spring Boot Docker 비공개 서비스, PostgreSQL 17을 구성합니다. Next.js의 `/api` 요청은 같은 도메인으로 들어와 Render 내부 네트워크로 전달됩니다. `/healthz`는 백엔드 상태를 확인합니다. GitHub Actions의 검사 통과 후 자동 배포하도록 설정했습니다. Blueprint는 유료 인스턴스와 DB를 사용합니다.

1. 이 폴더를 GitHub 저장소의 루트로 사용하고 Render에서 Blueprint를 연결합니다.
2. `APP_OPERATOR_EMAIL`, `APP_OPERATOR_PASSWORD`를 Render에서 입력합니다. 초기 계정 생성에는 12자 이상의 고유한 비밀번호를 사용합니다.
3. 운영용 데이터로 시작하려면 최초 배포 전에 `APP_SEED_CATALOG`을 `false`로 설정합니다. Blueprint는 관객과 운영자 데모 계정 발급을 꺼 두었으며, 로컬 Compose는 체험 모드를 켭니다.

서비스에는 결제 대행사, 이메일 확인 및 비밀번호 재설정, 외부 메시지 발송이 아직 연결되어 있지 않습니다. 예약 데모의 결제 방식은 현장 결제입니다.

## 이미지

홈, 공연 포스터, 극장 내부의 사진은 내장 ImageGen으로 제작해 [`frontend/public/art`](frontend/public/art)에 WebP로 저장했습니다. 포스터 6장은 생성한 콘택트 시트에서 분리했습니다.

<details>
<summary>ImageGen 제작 프롬프트</summary>

- **Hero** — Use case: photorealistic-natural. Asset type: original local photographs for the SCENE HOUSE performance booking website. Extra-wide theatrical website hero landscape, cinematic still photograph in an intimate 70-seat Korean black box theater in Seoul. Composition: a Korean female theater performer in modern black on the RIGHT one-third, side-on in amber spotlight, a round white warm follow spot visible above her, amber-and-oxblood velvet curtains and atmospheric haze, subtle illuminated empty audience in foreground, the LEFT 52% largely black/forest near-black with very low detail and intentional breathing room for big white HTML headlines. Natural film grain, art-house festival photography, restrained warm golden palette, very realistic skin and fabrics. No text, no logos, no borders. 3:2 landscape or wider, subject occupies right third.
- **Program** — Use case: photorealistic-natural. Asset type: original local photographs for the SCENE HOUSE performance booking website. A professionally photographed CONTACT SHEET containing exactly six equally sized rectangular theater publicity PHOTOGRAPHS in a strict perfectly aligned EDGE TO EDGE grid of THREE COLUMNS and TWO ROWS, no margins or dividers, every tile fills exactly 1/3 image width and 1/2 image height, for cropping into individual photos. Each tile composition centered with breathing room; six distinct publicity stills for contemporary performances in a Seoul arts venue. Top left: Korean contemporary theater, one silhouette center stage copper scarlet velvet curtains with orange backlight. Top center: deep blue contemporary dance solo with graceful Korean dancer reaching upward through electric-cobalt haze, dynamic motion. Top right: Korean woman in cream looking through an apartment window in warm diffuse butter-colored afternoon light, contemplative drama. Bottom left: amber stage photo of live jazz saxophonist in a burgundy jacket and acoustic bass in smoky club. Bottom center: black box theater still with one wooden stool under a pale spotlight, charcoal and cool sage. Bottom right: bright warm terracotta masked Korean puppetry/circus dramatic performance in textured costume with cinematic stage stars. Independent art theater festival publicity, tactile 35mm analog realism, rich purposeful color palettes, no text, no logos, no color blocks, no borders. Landscape canvas 3:2 or 4:3.
- **Venue** — Use case: photorealistic-natural. Asset type: wide editorial photograph for a Korean independent theater's visitor information page. A beautifully maintained compact 48-seat black-box theater in Seoul, viewed from the audience entrance in the top rear stairway. Deep evergreen-black walls, worn chestnut wood, neat upholstered oxblood cinema rows in foreground, simple black stage with soft warm work lights and a hint of curtain at edges. Empty, quiet and welcoming, believable modest real venue, richly textured analog editorial photography, clean architecture lines, no signage, no text, no logo, no people, wide landscape.

</details>
