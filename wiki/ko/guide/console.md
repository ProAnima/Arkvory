---
title: 웹 콘솔
---

# 웹 콘솔

웹 콘솔은 Arkvory의 브라우저 인터페이스입니다. 서버에 포함되어 있으므로 따로 설치하지 않습니다. 서버 주소 뒤에 `/console/`을 붙여 여세요. 서버에서는 `http://127.0.0.1:8080/console/`, [HTTPS](../install/https)를 설정한 뒤에는 `https://arkvory.example/console/` 같은 주소를 사용합니다.

콘솔은 [명령줄 클라이언트](../protocols/cli) 및 [SDK](../protocols/sdk)와 같은 HTTP API를 사용합니다. 서버가 모든 요청을 검사합니다. 버튼이 보이지 않는다면 사용 중인 계정이나 키로 해당 작업을 실행할 수 없다는 뜻일 뿐입니다.

## 화면 구성 {#layout}

사이드바에는 섹션이 나열됩니다. 페이지가 여러 개인 섹션에서는 제목 아래에 페이지가 탭으로 표시됩니다. 화면이 좁으면 [[ui:navigationMenu]] 버튼으로 섹션을 엽니다.

| 섹션                 | 페이지                                                                         |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

파일 페이지는 한 번에 리포지토리 하나를 다룹니다. 탭 옆의 [[ui:repository]] 목록에서 리포지토리를 선택하면 열려 있는 페이지가 그 리포지토리로 바뀝니다. [[ui:uploadFile]] 버튼은 이 페이지들의 맨 위에 있습니다.

[[ui:paletteOpen]] 버튼 또는 Ctrl+K(Mac에서는 Cmd+K)로 페이지를 열거나, 작업을 시작하거나, 이름으로 파일을 찾을 수 있습니다.

사이드바 맨 아래에 있는 내 사용자 이름을 선택하면 메뉴가 열립니다. 메뉴에는 [[ui:accountOpen]], [[ui:settingsConsole]], 화면 모양, 언어, [[ui:tourStart]], [[ui:reportOpen]], [[ui:signOut]] 항목이 있습니다. 휴대폰에서는 이 메뉴가 상단 표시줄에 있습니다.

각 페이지에는 `#/catalog`, `#/packages`, `#/backups`처럼 고유한 주소가 있습니다. 열려 있는 아티팩트의 주소는 `#/artifact/<repository>/<id>`입니다. 이 주소를 북마크하거나 다른 사람에게 보낼 수 있습니다. 주소에는 비밀번호, 키, 검색어가 포함되지 않습니다. 로그인하기 전에 링크를 열면 콘솔이 로그인한 후에 그 링크를 엽니다.

내 계정이나 키로 사용할 수 있는 페이지만 표시됩니다.

| 페이지                                                                              | 표시되는 대상                                |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | 관리자                                       |
| [[ui:backups]]                                                                      | 관리자와 복구 키                             |
| [[ui:services]]                                                                     | 복구 키, 그리고 위임된 권한이 있는 운영자 키 |
| [[ui:cluster]]                                                                      | [클러스터](../operate/cluster) 관리자        |

[[ui:sectionServer]] 옆의 점은 새 버전이 나온 경우처럼 그 섹션에 확인할 일이 있다는 뜻입니다.

## 로그인 {#signing-in}

로그인하기 전에는 콘솔이 로그인 카드만 표시합니다. [[ui:sectionHelp]] 섹션의 두 페이지는 계정 없이도 열 수 있습니다.

1. [[ui:accountName]] 필드와 [[ui:password]] 필드에 값을 입력하세요.
2. [[ui:signIn]] 버튼을 선택하세요. 세션은 12시간 동안 유지됩니다.
3. 사용자가 읽을 수 있는 첫 번째 리포지토리의 파일이 열립니다.

비밀번호 대신 키로 연결하려면 [[ui:keySignIn]] 항목을 열고 키를 붙여 넣은 다음 [[ui:connect]] 버튼을 선택하세요. 키는 이 브라우저 탭의 메모리에만 남으며, 콘솔은 키를 저장하지 않습니다.

[[ui:signUp]] 버튼은 관리자가 직접 가입을 허용한 경우에만 표시됩니다. 계정 메뉴의 [[ui:signOut]] 버튼은 세션을 종료합니다.

비밀번호를 변경하거나 개인용 액세스 토큰을 만들려면 같은 메뉴에서 [[ui:accountOpen]] 항목을 여세요. 개인용 액세스 토큰은 본인의 도구에서 사용하는 키입니다. [계정 및 액세스](../use/accounts)를 참조하세요.

### 첫 번째 소유자 {#the-first-owner}

새로 설치한 환경에는 계정이 없습니다. Windows 그래픽 설치 프로그램 `Arkvory-Setup-x64.exe`는 설치 코드를 직접 발급하고 코드가 들어 있는 콘솔을 열므로 3단계부터 시작합니다. Windows PowerShell 스크립트, Linux 또는 Docker로 설치했다면 모든 단계를 수행하세요.

1. 서버에서 관리자 권한으로 `arkvory owner-code`를 실행하세요. 일회용 설치 코드와 이 코드가 들어 있는 콘솔 주소가 출력됩니다.
2. 이 주소를 열거나, [[ui:navStart]] 페이지를 열고 [[ui:welcomeOwner]] 항목을 펼친 다음 [[ui:welcomeSetupCode]] 필드에 코드를 입력하세요.
3. 이름과 10자 이상의 비밀번호를 입력한 다음 [[ui:welcomeCreate]] 버튼을 선택하세요. 콘솔에서 자동으로 로그인됩니다.

코드는 24시간 동안 한 번만 사용할 수 있으며, 새 코드를 받으면 이전 코드는 대체됩니다. 이 양식은 계정이 하나도 없는 동안에만 작동합니다. 복구 키는 브라우저에 입력하지 않습니다. 소유자는 관리자입니다. 또한 소유자는 `arkvory-owners` 그룹을 통해 `releases` 리포지토리에 대한 쓰기 액세스를 얻습니다.

## 파일 {#library}

### 모든 파일 {#artifacts}

[[ui:catalog]] 페이지에는 리포지토리에 게시된 파일이 나열됩니다. 이름이나 메타데이터 값으로 검색할 수 있습니다. [[ui:filters]] 항목을 열면 레이블 하나로, 또는 정확히 일치하는 키와 값으로도 필터링할 수 있습니다. 각 행에는 이름, 크기, 게시 시각, 스테이지, 레이블이 표시됩니다. 파일의 세부 정보를 보려면 이름을, 파일을 저장하려면 [[ui:download]] 버튼을 선택하세요. [[ui:more]] 버튼은 다음 페이지를 표시합니다.

### 패키지 {#packages}

[[ui:packages]] 페이지에는 등록된 UPack 버전이 나열됩니다. [[ui:packageName]] 필드에 정확한 이름을 입력하거나, [[ui:filters]] 항목을 열어 [[ui:packageGroup]], [[ui:sortBy]], [[ui:groupBy]] 옵션을 고르세요. 목록이 바로 바뀝니다. 스테이지 열에는 각 버전이 어느 스테이지로 승격되었는지 표시됩니다. [패키지](../use/packages)를 참조하세요.

### 파일 기록 {#file-history}

`builds/game/1.4/GameSetup.exe` 같은 파일 경로는 새 콘텐츠를 여러 번 가리킬 수 있습니다. 변경할 때마다 새 버전이 만들어집니다. [[ui:history]] 페이지에서 목록에서 파일을 선택하거나, 경로를 입력하고 [[ui:historyLoad]] 버튼을 선택하세요. 각 버전이 작성자 및 시각과 함께 표시됩니다. 원하는 버전을 열어 원래 콘텐츠를 다운로드할 수 있습니다. 이전 버전을 복원하면 새 버전이 만들어지며, 아무것도 삭제되지 않습니다. [파일과 경로](../use/files)를 참조하세요.

### 아티팩트 세부 정보 {#artifact-details}

파일 페이지의 맨 위에는 파일 이름, [[ui:download]] 버튼, 그리고 키 없이 1시간 동안 유효한 링크를 만드는 [[ui:downloadLink]] 버튼이 있습니다. 그 아래에는 다음 항목이 있습니다.

- **요약**: [[ui:summarySize]], [[ui:summaryCreated]], [[ui:summaryHash]], 그리고 [[ui:copyHash]] 버튼.
- [[ui:stagesTitle]]: [[ui:stageAdd]] 버튼은 `qa`나 `release` 같은 스테이지를 아티팩트에 표시합니다. [[ui:promoteTitle]] 항목에서는 아티팩트를 다른 리포지토리에 게시합니다. [승격](../use/promotion)을 참조하세요.
- **속성**: [[ui:labels]], [[ui:collections]], [[ui:metadataFields]]. 저장하려면 [[ui:save]] 버튼을 선택하세요. 파일 자체는 변경되지 않습니다.
- [[ui:attachmentsTitle]]: [[ui:attachmentAdd]] 버튼은 매니페스트, SBOM, 서명, 보고서 또는 다른 파일을 이 빌드에 연결합니다. [[ui:attachmentHistory]] 버튼은 이전 세트를 보여 줍니다.
- [[ui:settingsAdvanced]]: [[ui:register]] 버튼은 UPack 아카이브를 인덱싱하고, [[ui:assign]] 버튼은 이 아티팩트를 파일 경로의 현재 콘텐츠로 지정합니다. 아티팩트 ID도 여기에 있습니다.
- [[ui:deletionTitle]]: [[ui:deletionInspect]] 버튼은 이 아티팩트를 아직 사용하고 있는 항목을 보여 줍니다. 삭제하려면 아티팩트 ID를 붙여 넣고 [[ui:deletionSubmit]] 버튼을 선택하세요. 삭제에는 `artifact.delete` 작업 권한이 있는 서비스 키가 필요합니다. 비밀번호 로그인, 개인용 토큰, 복구 키로는 삭제할 수 없습니다.

## 전송 {#transfers}

### 업로드 {#upload}

[[ui:upload]] 페이지에 파일을 끌어다 놓거나 파일을 직접 선택하세요. 콘솔의 다른 페이지에 놓아도 됩니다. 파일은 선택한 리포지토리로 올라가고 이 페이지가 저절로 열립니다. 업로드가 바로 시작됩니다. 콘솔은 먼저 파일의 SHA-256을 계산한 다음 파트로 나누어 전송합니다. UPack 파일은 자동으로 패키지로 등록됩니다. 완료된 파일은 아래에 나열되며, 이름을 선택하면 열립니다. 파일을 한 번에 여러 개 선택할 수 있으며, 차례대로 업로드됩니다. 리포지토리를 읽기만 할 수 있으면 페이지에 그 사실이 표시되고 업로드는 제공되지 않습니다. 다른 파일이 일시 중지된 동안 추가한 파일이 먼저 올라가고, 일시 중지된 파일은 [[ui:uploadContinue]] 버튼을 기다립니다.

[[ui:pause]] 버튼은 전송을 멈추고 업로드된 파트를 유지하며, [[ui:uploadContinue]] 버튼은 나머지를 전송합니다. 나중에 이어서 올리려면 [[ui:uploadId]] 값을 보관하세요. [[ui:resumeTitle]] 항목에 이 값을 입력한 다음 같은 파일을 선택하면 됩니다. 업로드 중에 페이지를 벗어나려고 하면 브라우저가 경고합니다. [전송](../use/transfers)을 참조하세요.

### 다운로드 {#downloads}

[[ui:downloads]] 페이지는 콘솔에서 다운로드하는 파일의 대기열입니다. 콘솔은 최종 파일을 저장하기 전에 각 파일의 SHA-256을 확인합니다.

- [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]], [[ui:downloadsClearFinished]] 버튼으로 대기열 전체를 제어합니다.
- [[ui:downloadSettings]] 항목에서는 [[ui:downloadConcurrency]] (1~8), [[ui:downloadInterval]], [[ui:downloadWait]] 값을 설정합니다. 같은 곳의 [[ui:downloadsHold]] 버튼은 대기열이 비어 있을 때 미리 새 다운로드를 기다리게 합니다.
- 페이지를 새로 고친 뒤에는 다시 로그인하고 이 페이지를 여세요. 대기열이 저절로 돌아옵니다. 그런 다음 각 파일을 재개하고 저장할 위치를 선택하세요.

대용량 다운로드에는 보안 주소(HTTPS 또는 로컬 컴퓨터)에서 연 Chrome 또는 Edge가 필요합니다. 임시 데이터는 브라우저의 비공개 저장소에 보관됩니다.

## 리포지토리, 액세스, 서버 {#resources}

### 사용자 및 액세스 {#users-and-access}

관리자는 [[ui:administration]] 페이지에서 사용자를 관리합니다. [[ui:createUser]] 버튼을 선택하면 이름, 비밀번호, 액세스를 묻습니다. 액세스는 리포지토리에 대한 읽기 또는 쓰기, 그룹, 관리자 권한 중 하나입니다. 이것만으로 그 사용자는 작업을 시작할 수 있습니다. 사용자나 그룹의 행에 있는 [[ui:accessManage]] 버튼은 관련된 모든 것을 모은 창 하나를 엽니다. 소속 그룹 또는 구성원, 리포지토리 액세스, 새 비밀번호, [[ui:disableUser]] 버튼이 여기에 있습니다.

리포지토리를 만드는 별도의 단계는 없습니다. 그룹이나 서비스 정책에 이름이 지정되는 즉시 리포지토리가 존재합니다. [계정 및 액세스](../use/accounts)를 참조하세요.

### 리포지토리 {#repositories}

[[ui:repositories]] 페이지에는 볼 수 있는 리포지토리가 표시되며, 각 리포지토리에 [[ui:repositoryRights]] 정보가 함께 나옵니다. 리포지토리 이름을 선택하면 해당 파일이 열립니다. 각 행에는 [[ui:repositoryStorage]] 버튼(할당량, 자동 정리, 물리적 정리가 목록 아래에 열리며, `storage.read` 또는 `storage.manage` 작업 권한이 있는 서비스 키가 필요합니다), 그리고 관리자용 [[ui:repositoryAccess]] 버튼이 있습니다. 미러링된 리포지토리에는 [[ui:mirrorBadge]] 배지가 표시됩니다. [리포지토리](../use/repositories)와 [스토리지](../operate/storage)를 참조하세요.

### 서비스 키 {#service-access}

[[ui:services]] 페이지에는 도구와 CI 시스템용 계정이 있습니다. 이 페이지를 보려면 복구 키 또는 운영자 키로 연결해야 합니다. [[ui:serviceCreate]] 버튼을 선택하고 이름을 입력한 다음 리포지토리와 권한을 선택하세요. [[ui:bindingRead]] 버튼과 [[ui:bindingPublish]] 버튼은 일반적인 권한 집합을 자동으로 채워 줍니다.

새 계정이 열리고 첫 번째 키를 만드는 양식이 표시됩니다. [[ui:keyIssue]] 버튼을 선택하세요. 시크릿은 한 번만 표시됩니다. 시크릿을 복사한 뒤 [[ui:keySaved]] 확인란을 선택하고 [[ui:keyActivate]] 버튼을 선택하세요. 활성화하지 않은 키는 15분 후에 만료됩니다. 키를 교체하려면 [[ui:keyRotate]] 버튼을, 키를 중지하려면 [[ui:keyRevoke]] 버튼을 사용하세요. [[ui:delegations]] 항목에서는 소유자가 운영자에게 제한된 관리 권한을 부여할 수 있습니다.

### 업데이트 {#updates}

[[ui:updates]] 페이지는 먼저 새 버전이 있는지 알려 줍니다. [[ui:updateCheck]] 버튼 또는 [[ui:updateInstall]] 버튼을 선택하세요. [[ui:updateSettings]] 영역에서 [[ui:updateAutomatic]] 옵션을 켜고 [[ui:updateHour]] 목록에서 시간을 선택하세요. [업데이트](../install/updates)를 참조하세요.

### 백업 {#backups}

[[ui:backups]] 페이지는 먼저 백업 상태가 정상인지 알려 준 다음, 가장 최근 백업, 다음 실행 시각, 백업 에이전트, 백업 보관소를 표시합니다. 각 경고에는 다음에 할 일이 나와 있으며, [[ui:backupScheduleOn]] 버튼을 한 번 누르면 매일 백업하는 일정이 켜집니다. 백업을 시작하려면 [[ui:backupRun]] 버튼을 선택하세요. [[ui:backupPoints]] 영역에는 복원 지점이 나열되며, 지점의 모든 바이트를 검증하거나 지점을 고정할 수 있습니다. [[ui:backupPlan]] 영역에서는 매일 실행 시각, 시간대, 보관할 지점 수를 설정합니다. 복원은 서버에서 실행하는 명령입니다. [백업](../operate/backups)을 참조하세요.

### 시작하기와 API 참조 {#getting-started-and-api-reference}

[[ui:navStart]] 페이지에는 새 서버의 첫 단계가 표시됩니다. [[ui:help]] 페이지에는 예제 명령이 나열됩니다. 그 아래에는 현재 계정이나 키로 호출할 수 있는 API 작업이 그룹별로 표시됩니다. [[ui:helpLoad]] 버튼은 이를 다시 읽습니다.

## 피드백 {#feedback}

로그인한 후 [[ui:reportOpen]] 버튼을 사용하면 허브를 통해 ProAnima Studio에 메시지를 보낼 수 있습니다. 이미지를 최대 6개까지 추가할 수 있으며, 답장을 받을 이메일 주소도 입력할 수 있습니다. 관리자는 서버 로그를 첨부할 수 있습니다. [[ui:reportShow]] 버튼을 선택하면 전송되는 내용을 정확히 확인할 수 있습니다.

## 모양과 언어 {#appearance-and-language}

[[ui:theme]] 설정에는 세 가지 옵션이 있습니다: [[ui:system]], [[ui:light]], [[ui:dark]]. [[ui:language]] 목록의 첫 항목은 기본값인 [[ui:languageSystem]]입니다. 콘솔은 브라우저의 언어 설정을 따르고, 맞는 언어가 없으면 영어를 사용합니다. 그다음에 콘솔의 모든 언어가 각 언어 자신의 이름으로 표시됩니다: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी, العربية. 페이지는 새로 고침 없이, 입력한 내용을 잃지 않고 즉시 전환됩니다. 아랍어는 오른쪽에서 왼쪽으로 표시됩니다. [[ui:help]] 섹션의 [[ui:helpDocs]] 카드에서 콘솔 언어로 된 이 문서를 열 수 있습니다. 브라우저에는 테마와 언어만 저장되며, 계정이나 리포지토리에 관한 정보는 저장되지 않습니다.

[[ui:settingsConsole]]은 Ctrl+, 또는 Cmd+,로 열리며, 이 설정들을 다른 ProAnima 제품과 같은 순서로 보여 줍니다: [[ui:settingsGeneral]] (언어), [[ui:settingsAppearance]] (테마), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]], [[ui:settingsAbout]]. 변경 사항은 바로 적용됩니다. 관리자에게는 라이선스, 업데이트, 통계 페이지로 가는 링크도 표시됩니다. [[ui:settingsReset]]는 이 브라우저의 언어와 테마를 기본값으로 되돌립니다. [[ui:settingsAbout]]는 관리자에게 버전을 보여 주고 제품 웹사이트, 릴리스 노트, 타사 라이선스, 법적 정보, 개인정보 보호로 연결합니다. [[ui:aboutCopy]]는 피드백에 필요한 정보를 복사합니다.

## 안내 둘러보기 {#guided-tours}

처음 로그인하면 짧은 둘러보기가 창의 주요 부분(섹션, 리포지토리 목록, 빠른 검색, 설정, 계정 메뉴)을 안내합니다. 주요 화면(아티팩트, 패키지, 아티팩트 세부 정보, 업로드, 다운로드, 사용자 및 액세스, 사이트, 백업, 모듈, 설정)은 처음 열 때 각자의 둘러보기를 보여 줍니다. [[ui:tourSkip]]는 항상 표시됩니다. [[ui:tourSkip]], Esc, [[ui:tourDone]]로 둘러보기를 끝내면 다시 저절로 열리지 않습니다. 계정 메뉴의 [[ui:tourStart]]으로 언제든지 현재 화면의 둘러보기를 볼 수 있습니다. [[ui:settingsConsole]] › [[ui:settingsGeneral]]에서 [[ui:settingsTours]]를 끄거나 [[ui:tourRestart]]를 선택하세요. [[ui:settingsReset]]도 둘러보기를 다시 켭니다. 브라우저는 완료한 둘러보기 목록만 저장합니다.

## Arkvory Pro {#arkvory-pro}

[[ui:modules]] 화면과 [[ui:settingsConsole]] › [[ui:settingsAccount]]의 [[ui:proOpen]]은 유료 모듈이 더하는 기능(중복 제거와 델타 전송)을 보여 줍니다. 라이선스가 없어도 데이터는 계속 읽을 수 있습니다. 콘솔은 Pro를 판매하지 않습니다. 같은 창에서 ProAnima Studio에 문의할 수 있고, [[ui:licenceHaveKey]]는 서버에서 키를 활성화하는 명령을 보여 줍니다. [라이선스](../operate/licenses)를 참조하세요.

## 관련 페이지 {#related-pages}

- [빠른 시작](./quick-start)
- [개념](./concepts)
- [계정 및 액세스](../use/accounts)
- [문제 해결](../operate/troubleshooting)
