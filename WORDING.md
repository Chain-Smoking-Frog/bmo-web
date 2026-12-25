# Wording

## How this document stands

- This is the guide to the Korean the console shows: the principle a sentence follows and the one Korean
  word each console concept is written as.
- It is kept by hand. A worker writing or changing UI text reads it, follows it, and adds a line when a
  concept first needs its word. No test reads it.
- The words themselves stand in `client/apps/web/i18n/locales/ko.yaml`; this guide says which word is
  chosen and how the sentence is written. A change to a word in the guide and a change to the pack that
  shows it are made together.
- The console's other languages — English, Japanese and Simplified Chinese — translate the Korean key for key
  (docs/web.md, 「Wording and the language pack」); 「The other languages」 below names the one word each of them
  writes a console concept as.

## The principle

- A Korean sentence uses the word people most commonly say for the thing, whatever its origin: a
  Sino-Korean word, a loanword in its usual Hangul spelling, or a native word, whichever is the one
  in everyday use.
  - Right: 위치, 질문, 단어, 이유, 툴바, 빌트인, 편집, 수정.
  - Wrong: a native word or coinage put in place of the common one — "자리" for 위치, "물음" for
    질문, "낱말" for 단어, "까닭" for 이유, "도구 띠" for 툴바, "붙박이" for 빌트인, "손대기" for 편집.
- A native word is written where it is the one people say — 파일을 열어, 줄을 바꿔 — and never
  because it is native. Plain writing is about how sentences read; it is not a preference for native
  words.
- The English documents a writer reads are written in English idiom, not in terms: a thing
  "stands" somewhere, holds "a place", is reached by "a road", leaves "a strand". A Korean text
  renders the meaning in the common Korean word, never the English word's native Korean twin.
  - A place is 위치, a queue's 순서 or a pool's 슬롯; to stand somewhere is 있다 or 표시되다; a
    road is 경로 or 방법; a strand is one 건 of a list.
- English is not dropped into the middle of a Korean sentence.
  - Right: "툴바를 눌러". Wrong: "toolbar를 눌러".
- English stays English only where no Hangul spelling is in common use:
  - Code identifiers, commands, file and path names — `max_tokens`, `bun run test`, `WORDING.md`.
  - Names of products, libraries and protocols — Nuxt UI, SSE, herdr.
- **A job is Job or 작업 in Korean text, never 잡.** This is the owner's own choice of the word.
  - Job where the text names this system's unit of work — Job #123, Job 워커, Job 보고, 다음
    Job, 실행 중인 Job — and wherever 작업 would read as the TODO item (항목) or as a work order
    (작업 지시서). A particle follows it as it followed 잡: Job이, Job을, Job은, Job으로.
  - 작업 where the text means the work itself rather than the unit that runs it.
- **A value is shown in words, never as JSON.** No label, cell, chip or row holds a JSON object or array as
  text: a list stands as its rows, an object as its named fields in this guide's words, a moment as a moment, a
  yes or no as a state word (켜짐/꺼짐, 예/아니요), and a long body in a block of its own with highlighting. A code the
  console has no words for stands as a sentence naming the code — "알 수 없는 코드 `unknown-thing`" — and never as
  the code's JSON.
- A concept not yet in the glossary is written by the principle above, and the glossary gains its word
  when it is first needed.
- **Korean is written as a Korean service would say it, never as a translation.** Before a line goes into the
  pack, read it alone: where it only makes sense by turning it back into English, it is rewritten.
  - A state is a noun or 됨/중, never a sentence about who decided it. Right: 조직에서 관리, 개별 설정, 회사 설정,
    허용 안 함, 상위 조직 설정 사용, 수정됨. Wrong: 조직이 정함, 직접 정함, 따로 설정함, 회사에서 정함, 막음, 위를 따름,
    배포 버전을 따름, 직접 수정함.
  - A wait is `<what> 대기 중`. Right: 답변 대기 중, 체크아웃 대기 중. Wrong: 답변을 기다리는 중, 체크아웃이 놓이기를
    기다리는 중. A condition is 완료 시, 배포 시, 충족됨. Wrong: 끝나기, 라이브에 올라가기, 이루어짐.
  - A list's heading names the thing. Right: 구성 항목, 추가되는 항목, 사용처, 확인 사항. Wrong: 담긴 것, 추가되는 것,
    쓰는 곳, 확인할 점.
  - A program is no person. A service 응답하지 않습니다, 거부했습니다, 제공하지 않습니다, 지원하지 않습니다. Wrong: 답하지
    않습니다, 받아들이지 않았습니다, 알려 주지 않습니다, 모르는 방입니다, 다른 유닛을 부르다 실패했습니다.
  - A thing not found is `<thing>을 찾을 수 없습니다`, never 그런 <thing>이 없습니다. A list not loaded is 불러오지
    못했습니다, never 읽지 못했습니다, which stays for a file or a value that cannot be parsed.
  - An English verb's native twin is not used for it: reach → 연결하다 or 도달하다 (never 닿다), stand → 있다 or 표시되다
    (never 서다), leave to → 자동 선택 (never 맡기다), attach a skill → 적용하다 (never 붙이다), hold → 사용 중 or 보유하다
    (never 잡다, 쥐다), wake and sleep of a session → 시작 and 종료 (never 깨어나다, 잠들다).
  - Instructions to the reader say 입력해 주세요, 선택해 주세요, never 적어 주세요, 넣어 주세요, 보내 주세요, 고르세요.
- **An error says briefly what happened** and appends no result the screen already shows. Right:
  서비스가 응답하지 않습니다. Wrong: 이 화면의 서비스가 응답하지 않아 화면을 불러오지 못했습니다.

## Console text

- The web console, its language pack and every message a control route hands it to show are
  written by this glossary as well as by the principle above.
- Each line is `<English concept> → <the Korean UI word>`, with the forms it takes and the forms it
  replaces. The word stands in every inflection: where the glossary says 삭제, a past tense is
  삭제했습니다 and a failure 삭제하지 못했습니다.
- what every owner shares, beside an owner's own pipelines and presets → 공용: 공용, 공용 기본값. Never 전역, 글로벌.
- what one service asked of another's right, as the administrator lists it → 서비스 권한 요청: 허용 and 회수, its states
  대기 중, 열려 있지 않음, 허용됨, 회수됨. Never 승인 요청, 거두기, 철회.
- delete → 삭제: 삭제, 삭제했습니다, 삭제하지 못했습니다, 삭제된, 삭제할까요. Never 지우다, 지우기, 지운,
  지워진, 지움; taking one entry out of a list is 삭제 or 제거, never 빼기.
- the picture a person, a room or a unit stands with → 사진: 프로필 사진, 방 사진, 조직 사진, 사진 선택; a unit's,
  an agent's or one's own taken away → 사진 삭제, 사진을 삭제했습니다, after which the unit stands as its icon and an
  agent or a person as its letter. Never 이미지, 로고, 아바타.
- edit a message → 수정: 수정, 수정됨, 수정했습니다, 수정하지 못했습니다. A message's words are 수정 and never
  편집, which stays for a setting's or an instruction's text where this guide already says so.
- react, reaction → 반응: 반응, 반응을 남겼습니다, 반응을 뺐습니다, 반응하지 못했습니다. Never 이모지 달기,
  응답, 리액션.
- pin a message → 고정, unpin → 고정 해제: 고정됨, 고정했습니다, 고정하지 못했습니다. Never 올리기, 내리기,
  박아 두기.
  - A usage group or item pinned to the title bar → 제목줄에 고정, 제목줄 고정 해제.
- sticker → 스티커: 스티커, 스티커 보내기, 스티커를 보내지 못했습니다. Never 씰, 붙임, 이모지 그림.
- a location a message shares → 위치: 위치, 실시간 위치 while its sender goes on sharing it. Never 로케이션, 좌표 as its
  name.
- spoiler (hidden message text) → 스포일러: 스포일러 표시, and its block folds by the in-place pair below.
  Never 가린 글, 숨김 글.
- hand a supervisor's session over, its next message opening a fresh session on the note it writes → 세션 넘기기: 세션
  넘기기, 넘기기, 세션 넘기기를 요청했습니다, 인수인계 메모; start it afresh → 세션 초기화: 세션 초기화, 초기화, 새 세션으로
  시작합니다. Never 핸드오프, 세션 리셋, 세션 삭제 — neither deletes anything of a room, which every sentence about them
  keeps saying (대화 기록은 그대로 남습니다).
- empty a room of its messages and files for everyone, the room and the sessions standing → 대화 기록 초기화: 대화 기록
  초기화, 대화 기록을 초기화했습니다, 대화 기록을 초기화하지 못했습니다. Never 대화 삭제, 방 비우기, 리셋 — 세션 초기화
  starts a supervisor's session afresh and touches no record, so the two stay apart.
- the room a supervisor's addition stood under its own name → 기본 방: 기본 방은 삭제할 수 없습니다. 삭제하려면
  감독관을 삭제해야 합니다. Never 메인 방, 개인 방 (개인 방 is a person's private room).
- the room a project holds, which only deleting the project removes → 프로젝트 방: 프로젝트 방은 따로 삭제할 수
  없습니다. 프로젝트를 삭제하면 함께 삭제됩니다.
- forward a message → 전달: 전달, 전달됨, 전달했습니다, 전달하지 못했습니다, 전달할 방. Never 포워딩, 넘기기,
  옮기기 — 옮기기 is moving a message's place, which this console does not do.
- mention → 멘션: 멘션, 멘션 후보, 멘션할 이름. Never 호출, 부르기, 지칭.
- a passage of a room's message quoted in the next message → 인용: the message menu's entry that starts it → 인용,
  adding it → 메시지에 추가, sending it alone at once → 답장 보내기, the words a person puts on it → 덧붙인 말 (none →
  덧붙인 말 없음), taking a chip out → 인용 제거, deleting it from a sent message → 인용 삭제. Never 발췌, 코멘트, 메모.
- a person who leaves the organisation, their account marked so → 탈퇴: 탈퇴, 탈퇴 처리, 탈퇴 처리할까요, (탈퇴) beside
  a name. Never 떠남, 퇴사, 삭제 — the account is kept, only its sign-in ends.
- the platform administrator's removal of an account, a unit or a room with everything kept of it in every unit → 영구
  삭제: 영구 삭제, 영구 삭제할까요, 영구 삭제했습니다, 영구 삭제하지 못했습니다; a removal stopped part-way and run
  again → 다시 시도; a kind of record no word stands for → 기타 기록. Never 완전 삭제, 영구 제거, 파기 — and never 탈퇴,
  which keeps the account.
- an agent's role, which gives its function bundles → 역할: 역할, 역할 추가, 역할 프롬프트, 종류 기본. A co-work role a
  work key names (`role:`) is 역할 too; where it stands on a screen beside the agent role it is told apart as 작업 키
  역할, and the agent role keeps the bare word. A function bundle → 기능 묶음; how many of a role's runs go at once → 동시
  실행, with what goes and waits as `2/3 실행 · 1 대기` and no agent switched on as 실행 불가. The text a role's runs carry
  after its prompt on one provider → 공급자별 프롬프트, each box named `<provider> 프롬프트`.
- whether a prompt the release gives still follows it → 배포 버전 사용; a person's own text → 수정됨, and
  `수정됨 · 배포 버전과 다름` where it differs from the release's; how many of a role's provider prompts are a
  person's own → `공급자별 프롬프트 {n}개 수정됨`; putting one back → 배포 버전으로 되돌리기, its question 배포 버전으로
  되돌릴까요?; its column → 배포 버전. Never 릴리스, 기본값으로 되돌리기, 원본, 사용자 지정, 배포 버전을 따름, 직접 수정함 for them.
- the whole text a run's system prompt opens with in place of the platform's opening → 기본 프롬프트, its length →
  글자 수. Never 베이스 프롬프트, 하네스 프롬프트.
- the tabs of 플랫폼 where the roles, the agents, the repositories and the models are kept → 역할,
  에이전트, 저장소, 등록 모델, 모델 파일. Never 에이전트 관리 for them.
- the tab of 플랫폼 where a unit's or a person's own agent settings stand → 에이전트 설정, beside the
  에이전트 tab of the rows.
- one seat of a role, on one road → 에이전트: 에이전트, 에이전트 추가, 에이전트 없음. An agent that names no road, and
  the setting by which an agent or a role follows its asker while naming a road of its own →
  요청한 감독관 설정 사용, its choices 켬 and 끔; what it lays over its role's preset → 역할 위에 덮어쓰기; one that carries a run → 실행 중. Never
  자리, 인스턴스, 워커 for the seat. Its own prompt, which stands in place of its role's → 에이전트 프롬프트; its dialog's
  tabs → 일반, 세션, 시스템 프롬프트, 기능. A setting of a person's own agent: the switch that sets it apart from its role
  → 개별 설정, what it stands as → 역할 설정 사용, 조직 설정, 개별 설정, 조직에서 관리; the press back to a default →
  기본값으로 되돌리기; the built-in MCP it uses → 빌트인 MCP; its sessions → 이어서 사용, 매번 새 세션. Never 공통 설정,
  상위 설정, 상속.
- the name an agent or a registered model is shown by, apart from the key every reference names it by → 표시 이름, its
  key → 키, shown beside it in muted type; one another of the same owner already holds → `이미 다른 에이전트가 쓰는 표시
  이름입니다.`, for a registration `다른 등록 모델과 겹치거나 쓸 수 없는 표시 이름입니다.` Never 별칭, 라벨, 닉네임.
- an item assigned by a model and a role, taken at its launch by whichever agent of the role running the model is
  free → 빈 에이전트: `<role> 빈 에이전트` on its line, `<role> · <model>` as the choice. Never 아무 에이전트, 자동 배정.
- the line a room shows while a supervisor works → 생각하는 중, its setting 생각하는 중 표시; what it is doing →
  생각하는 중, 답변 작성 중, 명령 실행 중, 파일 읽는 중, 파일 수정 중, 파일 검색 중, 웹 검색 중, 툴 사용 중, 작업 중.
  Never 다른 일을 하는 중, 마지막 움직임, 움직임 없음.
- supervisor → 감독관: 감독관, 감독관 추가, 감독관의 설정, 감독관 없음, 감독관 중단. Every agent that answers in rooms
  is a supervisor, and every sentence names it 감독관 alone; a screen never calls one 채팅 에이전트 or by a word for a
  partner in a chat.
- the kind beside an agent's name on a row of a picker that chooses people or agents → 에이전트, where a person's row
  shows their organisation: 에이전트 · `<name>`. The one place a supervisor is called 에이전트; its group heading stays
  감독관.
- the people a console room could not let in as it opened → `방을 만들었지만 {count}명을 추가하지 못했습니다.`, then
  one line each reason, `{names}: {reason}`. Never 실패한 사용자, 초대 실패.
- the supervisor that answers every room naming none → 기본 응답 감독관; the supervisor a search or browse run no
  supervisor delegated writes its brain for → 리서치 감독관; the supervisor a group room is added with, one of the
  person adding it owns or 감독관 없음 → 그룹 감독관.
- two supervisors recalling what the other learned → 기억 공유: 기억 공유, 기억을 공유할 감독관; taking a
  partner off → 해제. Never 뇌 공유, 기억 연동, 페어링.
- the road the researches a supervisor asks go out on → 리서치 모델, its choices 리서치 에이전트 설정 사용 (the default),
  감독관 설정 사용 and 개별 설정. Never 리서치 경로, 조사 모델.
- the session that answers a live talk → 답변 세션, its choices 별도 세션 (the default) and 현재 세션; the model of the
  separate one left unset → 감독관과 같은 모델; whether the two pass words to each other → 세션 간 소통. Never 스피커,
  띵커, 대화 에이전트, 핸드오프.
- a supervisor's session kept for one room alone, its switch on the room's 대화상대 and in the dialogs that name it →
  방 전용 세션. Never 별도 세션 (the live talk's), 전용 프로그램, 개별 세션.
- the supervisors a room names, which answer it → 부를 수 있는 감독관; the agents already answering in the room are never
  offered as choices. Never 호출할 수 있는 감독관; 호출 stays the mention's never-word.
- a supervisor's own account on a chat service, one to a service → 봇 계정: 봇 계정, its 계정 번호 (the number a room's
  대화상대 show it under) and its 비밀 값 (the value it signs in with, typed in its own window and never shown again: 바꿀
  때만 입력 once kept), each service's row saying 연결됨 or 연결 안 됨 and changed by 변경. Never 비밀 이름 for it, 봇 아이디, 봇 ID.
- a person's own supervisor, as it is titled → `{name}의 감독관`, the person's name with 감독관, or with the name its
  profile stands with where a company or the person set one (`{name}의 Dear`); its private room → the person's name
  alone, `{name}`. The person's name stands there, the login only where none stands; never the login with 감독관 beside
  a name, nor 비서, 개인 감독관 or 전용 감독관. The person themselves calls it 내 감독관, and its group on 플랫폼's 에이전트 at 나 is
  내 감독관. An agent is never called BMO, which is the product's name alone: BMO 서버, BMO 데스크탑 앱.
- the names that call a supervisor in a room → 부르는 이름: 부르는 이름, 부르는 이름 없음, 추가할 이름. Never 호출 이름, 웨이크
  워드, 별칭; 호출 stays the mention's never-word.
- a company's default for its people's supervisors → 기본 감독관, the platform's → 전역 기본 감독관; who may set their own
  supervisor → 감독관 설정 권한, each row 허용, 허용 안 함 or 상위 조직 설정 사용 (전역 설정 사용 on a company), a following row saying 상위 조직 설정 사용 · 허용 or
  상위 조직 설정 사용 · 허용 안 함 (전역 설정 사용 · 허용 or · 허용 안 함 on a company); the platform's own row → 내 감독관 설정, its choices
  기본값 사용, 허용 and 허용 안 함. Never 개인화 권한, 커스터마이즈.
- a program on a person's PC a service other than a messenger reads through, such as Outlook → 프로그램: 내 PC에 이 프로그램이
  설치돼 있고 로그인돼 있어야 합니다. Never 앱 for it, which is the console's own.
- what a row of 앱·도구·스킬 is → 앱, 도구 or 스킬, every kind at once in the filter → 모든 종류; who made one with no maker named
  → 직접 제작 for the reader's own, 설치함, or 제작자 정보 없음; where it is used → `역할: {names}`, `감독관: {names}`,
  `에이전트: {names}`, none → 사용처 없음; a tool the system alone runs → 시스템 전용. A role a reader is not told the name of →
  역할에서 사용 중; supervisors not named → 감독관이 사용 중, or 관리자의 감독관 전용.
  In the details: 종류, 설명, 제작자, 소속 앱, 사용처, an app's or a plugin's 구성 항목, a plugin's page → 마켓플레이스에서 보기, none written → 설명 없음; the app rows' state among them → 상태, and a list with no rows → 앱·도구·스킬 없음.
- a screen and its tools switched on and off as one → 앱; where they are switched → 앱·도구·스킬 on 플랫폼, at every node
  of its tree 나 among them, a shared skill and MCP server switched there as an app is. Its state → 켬 or 끔; a unit's choice of it → 켬, 끔 or 상위 조직 설정 사용 (전역 설정 사용 on a company), a following
  row saying 상위 조직 설정 사용 · 켬 or 전역 설정 사용 · 끔; a person's row → 개별 설정 or 조직 설정 사용, their own word taken
  back by 되돌리기, and where a link above them decided it 조직에서 관리 · `{unit}`, or 플랫폼에서 관리 for the
  platform's own link, the switch standing disabled at the state that link holds with nothing beside it to press;
  a unit deciding it for everyone below → 하위 조직 잠금, its undoing 잠금 해제, a row under it saying who
  locks it as every lock line does (below); the platform letting a company use one → 제공, one it does not →
  제공되지 않음; the platform's own row → 개별 설정 or 기본값 사용 (what its publisher declared), its recall → 긴급
  회수, 긴급 회수됨 and 회수 해제; a unit taking a company's shared app off its people's PCs → 회수, its question
  `<앱> 앱을 이 조직에서 회수할까요?`; a call to an app turned off → 조직 설정으로 꺼진 앱입니다. 잠금 here is the delegation
  chain's own word.
  Never 활성화, 비활성화, 사용 설정, 차단. 애플리케이션 stays the sidebar section's word.
- a tool of a person's own, which their supervisor makes on their PC → 개인 앱: 개인 앱, 내 개인 앱 (its settings section),
  개인 앱 없음; one placed build of it → 버전, when it was put → `{time} 업데이트`; going to the one before → 이전 버전으로,
  its question 이전 버전으로 되돌릴까요?; what it may reach → `앱 데이터만 사용`, `네트워크 사용 {addresses}`, `비밀 사용
  {names}`, each said under it — 등록한 주소에만 접속하고, 다른 곳에는 접속할 수 없습니다; 실행할 때만 내 비밀 보관함에서 값을
  받고, 값은 감독관에게 보이지 않습니다 — and what keeps it from running → `비밀 보관함에 없음 {names}`, 조직 설정으로 네트워크를 쓸
  수 없어 이 앱은 실행되지 않습니다, 조직 설정으로 비밀을 쓸 수 없어 이 앱은 실행되지 않습니다. Never 나만의 앱, 커스텀 도구,
  롤백, 복원, 인터넷 권한.
- the screens of a person's own apps, as the sidebar groups them → 내 앱; a screen of one that cannot open because the
  person's PC does not answer → `PC가 꺼져 있습니다.` Never 오프라인, 연결 끊김 for it.
- the company's shelf of shared plugins → 마켓플레이스 (BMO Marketplace as the brand), never 스토어, 앱 카탈로그, 마켓; sharing one → 공유, whom with → 공유 대상, the three scopes →
  팀, 상위 조직장, 회사 전체, and one named by hand → 직접 지정; putting a copy on one's PC → 설치 (설치됨, 조직에서 설치 where a
  head's turning on did), moving it to the newest → 업데이트, making it one's own → 복제; the owner ending a share →
  공유 중단 (공유 중단됨); a head turning it on for a unit → 조직에 켜기, off → 조직에서 끄기, taking it off every PC there →
  회수; the reviewer's text → 검토 보고서 (검토 중 while it is written); a head's consent → 승인 (승인 대기); the request to
  ship it for every company → 플랫폼 앱 요청; what it asks for → 요구 권한; the lessons a version leaves in its holders'
  agents' brains → 기억 묶음, never 메모리 팩, 기억 꾸러미. Never 마켓, 배포 for a share, 철회, 롤백.
- the kinds of what the 마켓플레이스 shares → 종류: 앱, 스킬, MCP, 페르소나, 기억 묶음, 시스템 프롬프트 and 툴, every kind at once in its
  filter → 모든 종류 (MCP 서버 in a sentence and a heading, as 이 MCP 서버의 도구);
  a skill asking for nothing → 권한 없음, under it 적용된 에이전트에서만 지침으로 사용됩니다; how an MCP server connects → 연결,
  its 방식 원격 or 내 PC에서 실행, its 주소, 인증 (없음, Bearer 토큰, `{header} 헤더`), 비밀 and 명령; an item's text filled in
  the other languages by the translator → 다른 언어 채우기, and text a translation wrote → 번역기로 번역됨. Never 기계 번역
  (기계 is a machine, 「기기」), 자동 번역 for the stored text (that is the browser's own reading on view).
  A name read in the reader's language where no line has room for 원문 보기 — a 내 앱 row of the sidebar — keeps the
  maker's in its tooltip as `원문: {name}`.
- what the 마켓플레이스 lists as one published thing, whoever published it → 플러그인, which holds any mix of apps,
  skills, MCP servers and the other kinds, each named as what it holds (its install and switch ask as 이 플러그인을
  설치할까요?, 이 플러그인을 끌까요?), the platform's own services among them → 빌트인 (서 있는 대로 선 채 꺼지지 않음을
  빌트인, its switch pulled → 빌트인 (꺼짐)), other plugins it needs → 의존 플러그인; who published it → 게시자, where its
  source stands → 저장소, what it puts into the platform → 주입 (never 기여), the values an install puts there → 주입되는
  값, its page's tabs → 세부 정보, 검토·버전 and 원본, what it needs → 필요 항목, the version an install
  fixed it at → 고정된 버전, the versions the shelf holds → 버전 기록, the one the reader holds → 사용 중. Never 확장 기능 for it;
  확장 and 축소 stay the words of the control that opens and puts a thing away.
- what a plugin holds → 구성 항목, what of its bundle is neither installed nor run → 설치되지 않는 항목 (훅, 명령, 에이전트);
  what it is used for → 카테고리 (파일 및 문서, 커뮤니케이션, 생산성, 데이터 및 분석, 개발, 디자인 및 미디어, 업무 운영,
  연구 및 학습, 유틸리티, 기타); its listing's fields → 이름, 한 줄 소개, 자세한 설명, 아이콘, 문서, 지원, 웹사이트,
  개인정보 처리방침, 개발자, 등록일.
- how a plugin is presented, apart from what it holds → 소개: 소개 수정; the share dialog's tabs → 구성 항목, 소개, 공유 대상;
  the name its address carries → 키, as an agent's; a later share under the same key → 새 버전 공유. Never 리스팅, 올리기.
- the marketplace list's orders → 정렬: 인기순, 최신순, 이름순; its filters' every-value choices → 모든 카테고리,
  모든 종류, 모든 공유 대상; holding anything but an app, a skill or an MCP server → 기타. A plugin's page lists
  관련 플러그인; the question an update puts → 추가되는 항목, 제거되는 항목, 추가되는 권한.
- an item installed by its address → 저장소에서 설치 (its dialog → GitHub 저장소에서 설치), reading it before anything is
  kept → 저장소 읽기, what it files under → 종류, how many hold it → {count}명 설치, its own mark beside its name → its
  icon, shown without a name of its own; a repository that has moved past the pinned commit → 업데이트 있음, the same word
  a newer shared version earns.
- an outside skill registry the 마켓플레이스 installs from → 레지스트리 (설치 door and dialog → 레지스트리에서 설치), its list's
  next page → 더 보기, back to it → 목록; what its own scan says of a version → 레지스트리 검사: 이상 없음, 주의, 악성,
  검사 안 됨; the source hash shown → 해시; our reviewer's pass before an install stays 검토. Never 저장소 for it, which is
  a repository.
- the language the console speaks to an account → 언어: 언어, 화면과 알림에 쓰는 언어, 언어를 저장하지 못했습니다, 지원하지 않는 언어입니다.
  Never 말 for it.
- a person's skills kept at home → 내 스킬 (its settings section), 스킬 없음, 새 스킬, 스킬 편집; its parts → 이름, 설명 (what
  the agent reads to know when to use it), 본문, 참조 파일; where it came from → 직접 만든 스킬 or 마켓플레이스에서 설치.
- giving an agent a skill or an MCP server → 적용: 에이전트에 적용, 적용된 에이전트, `적용된 에이전트: {agents}`, the agent's control and its
  form → 스킬·MCP; an agent whose line takes none → `이 에이전트에는 스킬을 적용할 수 없습니다.` Never 연결, 장착, 할당, 활성화 or
  붙이다 for attaching. The skills and MCP tools the system hands an agent of its own, listed first in that form → 빌트인, each
  checked where the agent uses it; the organisation withholding the change → `스킬·MCP 변경: {decided}` with the lock line's
  words (below), its refusal 조직 설정으로 스킬·MCP를 바꿀 수 없습니다.; a declaration holding them → 빌트인: 조직에서 고정;
  an item installed there from its address → 저장소에서 설치, as the 마켓플레이스 says it.
- the platform's word on an app at 전체 → 전역 설정, its choices 제공 or 제공 안 함 and 켬 or 끔; the platform's word for
  one company or unit → 회사별 제공; a row's line → 모든 회사에 제공 (`{n}곳 제외` after it), `{n}곳에 제공` or 제공하지
  않음, a company or a unit counted by 곳. Turning an app off everywhere at once → 긴급 회수, its question
  `<앱> 앱을 모든 곳에서 끌까요?` and its way through 회수; its state → 긴급 회수됨; its undoing → 회수 해제. Never 강제
  종료, 비상 정지, 철회.
- where a part of a supervisor's profile came from → 개별 설정, 회사 설정; the deployment's own wears the default's
  mark, `감독관 (기본값)`. How a supervisor speaks and behaves, as text → 페르소나. Never 성격, 말투 설정, 프롬프트.
- a role's slot, one of the runs its agents let in at once → 역할 슬롯, 슬롯; a slot kept by a reservation → 예약, counted
  as `1 예약`. Never 자리, 칸, 풀.
- what an agent is doing now → 상태, its column's name: an agent with nothing going → 유휴; a supervisor answering in
  rooms → 답변 중; a run of a role's agent → the pack's word for the source that asked it (Job, 협업, 요청 …)
  and what it works on. Never 쉬는 중, 대기 or 비어 있음 for an idle agent: 대기 is a run waiting in its role's line.
- a run named where a person reads it → its own name: `job-<번호>` for a job's run, with its 항목 and the agent that
  did the work beside it (`job-908260`, then `#3999 · coder-01`). A screen may instead name the work the run does, as
  the sidebar row of a run does; what it must not do is name the same run three ways on three screens. 실행 is the word for a run, and Job the unit of work
  it is a run of (above). Never the run ledger's row name, which stands the 체크아웃 before the run, never the 세션
  id, and never a 체크아웃's name, in a run's place. A screen that speaks of the session itself says 세션 and gives
  the session's own id; a place's own name is none of a run's names either.
- the whole deployment resting while the platform's Claude logins are at their limit or the service is down → 휴식:
  an agent whose road it closes → `휴식 중 · {time}까지`, or 휴식 중 alone where it names no moment; its kinds → 사용량
  한도, 공급자 장애; ending it by hand → 휴식 끝내기. The owner's chat told of a restart and of a rest → 재시작 알림, 휴식
  알림. Never 쉬는 중, 휴면 or 잠자기.
- one agent resting on its own, the switch the owner sets on an agent's row so it takes no work of its own while
  the supervisor may still hand it one job by name → 휴식: an agent at rest shows `휴식` on its row, and the switch is
  휴식. It is the owner's own word and is never taken away from the agent's switch: the whole deployment resting
  (above) is told apart by its own sentence, `전체 휴식` with its kind beside it, never by naming the agent's switch
  differently. A seat at rest still takes a run named for it, so its row never says it is off; switched off is
  `enabled`, another thing. Never 자동 수령, 대기, 유휴.
- one agent resting for its provider's automatic rest hours → the switch is 자동 휴식 시간에 휴식, the state `자동 휴식 ·
  {time}까지`, and working it through this peak 지금 작업하기; a queued item every seat of which rests so says
  `모든 에이전트 자동 휴식 중` (`agents_peak_resting`). Never 휴식 alone for it, which is the switch above.
- a job or a seat waiting because the model's own server refused it for the runs it serves at once → exactly
  `서버 동접 한계 도달`, on the agent's row whose road it is and on a room's working
  line while a run's request waits on that server, with nothing added
  and nothing taken away. Its kind is the agency's reason code `server-concurrency`. Never 동시 접속 초과, 서버
  대기, 처리량 한도.
- the place an agent takes work of its own from, the supervisors' own queue or one project → 소속, its values
  `전체 대기열`, `프로젝트 · {번호}` and `직접 지정한 일감만` for an agent of no place, which takes only the jobs named
  for it. Never 소속 큐, 담당 or 영역. The word for the seat itself stays 자리.
- an agency reason code, read off what holds a room's or an agent's run back → one fixed phrase of the console's
  own per reason: `감독관 답 대기`, `실행 실패로 대기`, `기기 여유 없음`, `빈 체크아웃 대기`,
  `실행 준비 중`, `지정한 조건 대기 중`, `서버 동접 한계 도달`, `담당할 에이전트 없음`, `대기열 일시정지됨`,
  `실행할 수 없는 저장소`, `일을 받을 저장소 없음`, `알 수 없는 역할`,
  `지정한 에이전트가 실행을 거부함`, `빈 체크아웃 없음`, `모든 에이전트 사용 중`, `모든 에이전트 휴식 중`,
  `모든 에이전트 자동 휴식 중`, `에이전트 사용 불가`, `대기열 처리 실패`, `지금 시작 가능`.
  Where the queue's own ordered take could not work an item the line says `대기열 처리 실패`
  (`take-failed`), which is the platform's fault to mend and not the item's wait; what the job service said of why
  is never shown, only its code. Where every seat that could take the item is resting the line says
  `모든 에이전트 휴식 중` (`agents_resting`), in the owner's own word for the switch (above), never `사용 중`, which
  says a run stands on the seat. The machine's
  own lack of room is `기기 여유 없음` (`machine-room-held`), which is where the machine is, never `서버`; a kept
  answer waiting for a checkout is `빈 체크아웃 대기` (`checkout-held`) and one being carried out now
  `실행 준비 중` (`start-kept`).
  Each stands for the agency's reason code, never for its sentence, which is English of the agency's and is never
  shown; a code the console has no phrase for yet is left unsaid. Never 이유, 사유 followed by the agency's words.
- what an item was set to wait for, read part by part off the agency's one answer of where an item stands: its name
  on the line is 대기 조건, and the note the orderer left is 남긴 메모, the note's own words standing as
  written. `<번호> <제목> (<상태>) 완료 시` for an item's end, `<번호> <제목> (<상태>) 배포 시` for its going live,
  `<자리> 사용 가능 시` for a seat freeing, `<시각> 이후` for a moment, `조건을 확인할 수 없음: <원문>` where no part can
  be read, and `지정된 조건 없음` where nothing was named. An item the job service holds none of is `<번호> 없음`,
  and an item this read could not reach is `<번호> 불러오지 못함`, never one for the other. Where every part has come and
  the item has not been taken up, the line under them says `조건은 모두 충족됨 · 아직 시작 전`; where only some
  have, each of those carries `충족됨`, and a part whose having come could not be read says
  `충족 여부 확인 불가`. The state inside the brackets is the word the row of that item already wears (진행 중,
  대기, 완료, 배포 대기), never a second vocabulary for one item.
- why an item in the queue with no job of it under way waits, kept on the item itself at the moment the event that
  put it in the queue happened (the job service's docs, "Its waiting reason"; the agency's docs, 「item states」),
  read off the agency's one answer of where an item stands → one fixed phrase of the console's own per reason, on
  the row: `raised` → `새로 등록됨`, `approved` → `결재 완료, 대기 중`,
  `job-stopped` → `마지막 Job이 중지됨`, `hold-released` → `보류 해제됨`, `lease-released` → `작업 배정 해제됨`,
  `lease-expired` → `작업 배정 만료됨`, `queued` → `순서 대기 중`. The 남긴 메모 the orderer left stands
  on the same row ahead of the codes, its own words as written. A code the console has no phrase for yet is left
  unsaid, and the agency's own sentence is never shown. Never 잡 for Job (above), and never 이유, 사유 followed by
  the agency's words.
- where an item stands, in the one word the console wears for each place the agency answers it by (its
  `docs/api.md`, 「item states」), the same word on the list, the item's own page and the job's page: `unread` →
  상태 확인 안 됨, `dropped` → 폐기, `merged` → 병합됨, `reporting` → 결과 보고 중, `done` → 완료, `stopping` →
  중지하는 중, `held` → 보류 (the owner's own hold alone; a hold waiting for an item not ended yet reads 후속 대기, any
  other hold reads 확인 대기, and both stand in the 대기 beside the places that start by themselves),
  `awaiting-approval` → 결재,
  `closing` → 병합 중, `awaiting-deploy` → 배포 대기, `deploying` → 배포 중, `waiting-seat` → 에이전트 대기,
  `waiting-model` → 모델 대기, `starting` → 시작 중, `reviewing` → 검토 중, `checking-live` → 배포 확인 중,
  `working` → 진행 중, `waiting` → 대기, and `waiting` with the reason `close-wait` → 마감 대기, an item whose work is
  done and which only waits for its close, standing in the 대기 all the same. 결재 names an item awaiting the owner's
  approval, 대기 the items that start by
  themselves once what they wait for is there: a place waiting for an agent or a model, a hold waiting for an earlier
  item (후속 대기) and a hold left for a check (확인 대기), each a chip on
  the row. A merged commit waiting to go live (배포 대기) is a chip on a row of the 배포 중 tab. The TODO tabs follow the order work is taken up: 전체, 결재, 대기, 진행 중, 배포 중, 보류, 병합됨, 폐기, 완료;
  there is no 배포 대기 tab. A place is never
  written as the code itself and never as a second word for a state the row already wears: `병합 중` is the close
  taking its commit in, `배포 확인 중` is work read off the running system, `중지하는 중` is the way into a hold the
  owner asked for. Never 좌석 대기, which names the seat rather than the agent the item waits for, and never
  검토 대기 for the place `reviewing`, which is being read already; the wait line under it says what the review waits for.
- what a job under way waits for, read off the kind the agency answers it by, said the same way on the row, the
  item's own page and the agent's row: `background-work` → 남은 작업 완료 대기 중, `command` → 셸
  명령 완료 대기 중, `answer` → 답변 대기 중, and where the job gave its checkout up while that answer
  waits → 체크아웃 반납 후 답변 대기 중, `seat` → 빈 에이전트 대기 중 (only where the seats are taken or no reason is told; by its reason: the
  stage's ask open → 감독관 답변 대기 중, the supervisor's condition → 감독관 지정 조건 충족 대기 중, every free
  agent holding another ask → 빈 에이전트의 다른 작업 답변 대기 중, ready to be given or a reason with no word →
  에이전트 배정 대기 중, any other reason → the queue's word for it), `room` → 기기 여유(메모리 등) 확보 대기 중, `road` → 모델 응답 대기
  중, `supply` → 모델 공급 대기 중, `card` → 카드 사용 대기 중, `checkout` → 체크아웃 대기 중, `review` → 감독관 검토 대기 중 (where the job gave its
  checkout up → 체크아웃 반납 후 감독관 검토 대기 중; the send a review owes where no check stands → 감독관의 병합 진행
  대기 중 or 감독관의 배포 확인 진행 대기 중). Beside the kind's own word the line carries what
  it stands on (the words the program launched the work with, or its command line where it was launched with none),
  how far its runner says it has come as `<n>개 통과 · <m>개 실패`, when its log last grew as `마지막 기록 <시각> 전`, and
  when it began as `<시각>부터`, and how long the wait has stood. A run that stands without progress → 진행 없음, and a check
  that keeps failing over a checkout that did not change → 수정 없이 같은 검사 <n>번 연속 실패, each with `<시각>부터`; the field that finds them → 멈춤.
  A kind the console has no word for is said as `<이름> 대기 중`, never left unsaid,
  and the agency's own English sentence is never shown. A job resting on work its program left running, or standing in
  shell commands, is told apart from 작업 중 by its line's mark, which turns none: only a run under way spins its own,
  and the hourglass stays the wait the job marked for itself. Never a bare 대기 중 that does not name what is
  waited for, and never 자리 대기, which names the seat rather than the agent the job waits for.
- a repository the agency runs jobs in → 저장소: 저장소, 저장소 추가. Never 리포지토리, 레포, 워커 for the place.
- a supervisor's road in use, the provider and model its runs go out on → 공급자 · 모델, its fields 공급자, 모델, 강도,
  생각 and 답변 상한; a session's compaction threshold → 압축 기준; keeping a prefix warm → 캐시 유지;
  a role's sessions kept or opened anew → 유지, 새로. Never 라우트, 라우팅, 우선순위 목록.
- the second model a road's own model consults when it chooses → 어드바이저: 어드바이저, 어드바이저 모델, 어드바이저 호출;
  none chosen → 끔, the road's off word as 생각 has it, never 없음 or 사용 안 함 among its choices. Never 조언자, 자문 모델,
  상담 모델.
- the model an agent's road names for its subagents → 서브에이전트 모델; none named → 지정 안 함, never 없음 or 끔, since
  the subagents still run on a model.
- a repository, where executing work runs → 저장소: 저장소, 저장소 추가, 작업 저장소; the model a repository pins →
  고정 모델; no pin → 역할 에이전트. A deployment's own model → 등록 모델; a file its engine serves → 모델 파일.
- a repository that is a folder holding other repositories' checkouts, its own tree never written by its jobs → 우산
  저장소: 우산 저장소, 우산 저장소에서는 노드 체크아웃을 사용하지 않습니다. Never 엄브렐러, 상위 저장소, 묶음 저장소.
- the checkouts made beside a repository's base, one for each job at work in it at once → 추가 체크아웃.
- the empty folder an item naming no repository is worked in, host work → 빈 작업 폴더: 배정 없음 (빈 작업 폴더). Never
  기본 워커 or Built-in 워커, since no worker stands behind it.
- the one checkout an item's assignee names, on a work node, that a job waits for → 지정된 체크아웃: 지정된 체크아웃
  대기, 지정된 체크아웃이 모두 사용 중. Never 빈 체크아웃, since every other job is given a checkout of its own.
- a value the service settles itself rather than one fixed → 자동, `자동 (기본값)` among the choices. Never 오토, 알아서.
- the road a role's next run goes out on → 지금. What chose a job's road → 항목 지정 (the
  item's own model), 강제 지정, 고정 모델 or 공급자 순서. Never 고정 for a force, which is a repository's pin.
- putting one road of a supervisor's list in use at once, its place in the list kept, so its next run goes out on it
  → 지금 사용, a switch named `{road} 지금 사용`, on for the road in use. Never 즉시 활성화,
  우선 사용, 강제 사용.
- changing a road already standing in a list, in its row → 편집, its button's name `{road} 경로 편집`.
- the button at a table row's trailing edge opening that row's settings → `{name} 설정`, a gear with no words; a
  switch shown in a cell → 켬 or 끔.
- a value equal to the default a service states → `<value> (기본값)`, after the value and never in its place; a
  setting a service leaves to its own default without naming the value stands empty with `(기본값)` as its
  placeholder; a setting whose default no service states stands empty, with no word.
- the documents a repository's runs carry ahead of their work → 먼저 읽을 문서. Never 프리픽스 문서.
- returning a session that answered on a lower model to its own → 원래 모델로 되돌리기. Never 강등 복원.
- a role → its name alone, the kebab-case key the agency holds it under (`worker`, `scout`, `voyager`,
  `seeker`, `producer` …): never translated and never the row's label, on every screen that names one.
- a supervisor whose road cannot take a run now → 답할 수 없음.
- a supervisor's tool limit, the capabilities its sessions may hold → 도구 제한; a capability stands by its own name
  (`program.files`), never translated. Never 도구 한도, 허용 도구 목록.
- the operating system's user a program runs as → 시스템 사용자: 소유자의 시스템 사용자. Never 계정 for it, which stays
  for a login. The folder the units keep their data under → 데이터 루트. Never 데이터 폴더, 루트 폴더.
- what an agent left under way for a room → 진행 중: a watch → 감시, a reminder → 알림, a supervisor's background subagent →
  서브에이전트, its background shell command → 셸 명령, a job the room launched → Job; how long one has run → `실행 중
  {time}`, a job's `시작 중 {time}` or `검토 중 {time}`. Ending one → 중지, and a watch → 해제, the question 진행 중인 작업을
  중지할까요? or 감시를 해제할까요?, done 중지했습니다 or 해제했습니다, with `함께 중지됨: {names}` for what ended with it;
  what it wrote → 출력, opened by 출력 보기, its last lines `마지막 {n}줄` and the whole of it 전체 로그; its item → Job
  보기. Never 하위 에이전트, 백그라운드 작업, 쉘, 잡, 멈추기, 종료 or 킬.
- the answers one send of a round wrote, before the one it went on with → 쓴 답, each opened by 받은 말 (words handed
  over) or 작업 알림 (the program's own notice); never 판, which reads as 판정.
- a round's record on its answer → 판정 기록: 판정 기록, 기록, 펼치기, 접기. The one press carrying the send's
  brain, calls, drafts and judgement; its parts say 브레인, 툴 사용, 드래프트, 판정.
- one of the system instructions a supervisor's message passes in order before it goes out → 지시 단계, the kind its
  record stands under. A stage stands under its own name, a kebab-case key
  never translated. Never 질문, 검토 단계 or 체크리스트 for a stage.
- the fixed check before the stages of how a message addresses the people it answers → 호칭 확인. Never 감사, 오디트
  or 이름 점검.
- the check of the words that arrived while a round worked → 도착 확인. Never
  새 말 확인 or 추가 메시지 점검.
- how a send of a round's pipeline ended, in its 드래프트 line → 답변함, 보냄, 넘김, 실패, and 사유 없이 넘김 for a skip that
  named no reason and was asked once more; how the 호칭 확인 or a stage ended → 통과 where the message went on as it stood,
  수정됨 where it rewrote it, 실패. Never 다시 질문, 패스 or 리비전 for a send.
- a room's situation note → 상황: 상황, 방의 상황, 방의 상황 보기, 이 방의 지금 상황, 갱신, 상황 노트 없음. Never 현황,
  상태 노트, 컨텍스트 노트.
- the calendar → 캘린더 (the screen, and one calendar in it); an event → 일정, as in 내 일정, 조직 일정; a reminder → 알림; a recurrence → 반복.
- a memory's schedule on the brain's screen, when it wakes for a promise → 알림 일정: 알림 일정, 다음 알림, 알림 기록,
  일정 수정, 일정 삭제, 이번만 건너뛰기, 시각 변경, 일시정지, 재개, 전달됨, 전달 안 됨. Never 스케줄.
- who writes an organization calendar's events → its choices 소유자만 (the calendar's owner and those the relations let
  govern it), 소유자와 작성자 (an event's creator besides) and 모두. Never 관리자만 or 관리자와 작성자: 관리자 alone is
  never a reader's word, as 플랫폼 관리자 says below.
- a received schedule's detail on the calendar → its rows 제목, 일시, 담당자 (the person it is assigned to) and 출처 (the
  source it came from, by its name), with 종일 after ` · ` for an all-day one; the way to the item it stands for, offered
  on the reader's own schedule alone → 열기. Never 날짜와 시간 or 일정 시간 for 일시, and never 소스, 원본 or 보낸 곳 for 출처.
- a date picker's paging buttons → 이전 달, 다음 달 among the days; 이전 연도, 다음 연도 among the months and on the
  outer pair; 이전 연도 범위, 다음 연도 범위 among a run of years. Never 지난달, 저번 달, 전년, 다음 해, 이전 연대.
- a select's list, the same on every screen → its search field 검색; nothing matching what was typed → 찾은 항목
  없음; a list holding nothing → 항목 없음, unless the screen's own word for its list is given here; a search the
  server refused → 검색하지 못했습니다; words typed that no choice holds, offered as a new value → "{value}" 추가.
  Never 검색어 입력, 결과 없음, 데이터 없음.
- a room's search, in its menu and in the box of its row → 검색; the box's count at its right as `{at}/{n}`, and `0/0`
  where nothing holds the phrase; the buttons beside it → 이전 결과, 다음 결과; a search that could not be made →
  대화를 검색하지 못했습니다. Never 대화에서 찾기, 찾을 말, 찾은 메시지 없음 or 이전 메시지 더 불러오기.
- the button at the end of a field typed into that opens its list of choices, an input menu's → 목록 열기, the name
  a screen reader reads for it on every screen. Never 옵션 표시, 팝업 표시, Show popup.
- a booking of a company's resource, and the act of making one → 예약: 예약, 새 예약, 내 예약, 예약 취소, 예약을
  취소할까요, 이 예약만, 반복 예약, 예약 {n}건, 예약 없음; the person who made it → 예약자. It is the same word a role's
  slot kept by a reservation takes (above), each on its own screen. Never 예매, 대여, 부킹, 신청.
- a thing a company books, a room or anything else → 자원: 자원, 자원 추가, 자원 없음, 자원이 없습니다; its fields →
  종류, 위치 (위치 없음 where none is set), 좌석 with its count `{n}석`, 승인 필요, 담당자; the company it is booked in →
  회사, the reader's own `{name} (내 회사)`. Never 리소스, 시설, 설비, 비품, and never 유형 or 타입 for its kind.
- taking a resource out of use, which cancels its standing bookings and has no way back → 삭제: 삭제, 자원을
  삭제할까요. Never 보관, which keeps a thing to be brought back by 복원.
- the people who approve a resource's bookings → 담당자: 담당자, 담당자 {names}, 이 자원의 담당자. Never 관리자, which
  is the platform administrator's word, nor 승인자 or 책임자; and never 소속, which is what a thing belongs to (below).
- a booking that waits on a resource's 담당자 → 승인 필요 on the resource; a booking's state → 승인 대기 while it waits,
  예약됨 once it holds, 거부됨 once refused; the 담당자's acts → 승인, 거부, 승인되었습니다, 거부되었습니다, 예약을
  거부할까요; why it was refused → 사유 (선택) as the field and
  `거부 사유: {reason}` where it is shown; the 담당자's tab of waiting bookings → 요청: 승인 대기 중인 요청이 없습니다.
  Never 허용, 거절, 반려, which stays a job review's word, nor 신청 for a booking that waits.
- a project, the space one undertaking is carried on in → 프로젝트: 프로젝트, 새 프로젝트, 내 프로젝트, 참여 중, 조직 프로젝트;
  its people → 멤버 (멤버 추가, 멤버 제거), a unit joined whole → 참여 조직; what it links → 항목 (항목 연결, 연결 해제), its
  groups → 구역; what it is → 맥락; a goal it holds, carrying the queue's Jobs within, gathered on its tab 목표 beside
  its checklist → 목표: 목표, its states 계획 중, 진행 중, 끝남, how far it has gone → 진척도; a problem it tracks → 이슈
  (열림, 진행 중, 해결됨, 닫힘; 심각도 낮음, 보통, 높음, 긴급); its queue's items → Job (above), raised with Job 추가; a line
  of its checklist → 할 일, added with 할 일 추가, and never the word for a queue item; the agents
  a member keeps for it alone → 에이전트, set by 지정 and taken back by 지정 해제; a role the reader keeps none of there,
  worked by their global agents → 전역, one they keep their own for → 전용. Retiring one → 보관, bringing it back →
  복원. Never 프로젝트 목표 or 단기목표 for its goal, nor 진행률 for 진척도, nor 워커 for its agents, 초대 for adding a
  member, 빼기 for taking one out, 과제 or 태스크 for a 할 일.
- another room a project's session also answers in → 연결한 방: 연결한 방, 연결한 방 없음; linked and unlinked by
  연결 and 연결 해제. Never 링크된 방, 참여 방. Seen from that other room, the link itself → 세션 연결: 세션 연결,
  `{room}`의 세션에 연결됨, 다른 방의 세션에 연결됨, the last where the reader does not read the room.
- a supervisor a project alone holds → 전용 감독관: 전용 감독관 만들기, its row's mark 전용, at rest 휴식 중, removed by
  삭제. 전용 감독관 names this alone, never a person's own supervisor. Never 프로젝트 감독관, 내부 감독관.
- an agent's switch to be copied into projects and take project work → 프로젝트 사용: 프로젝트 사용, its
  state 켬 or 끔.
- the theater → 극장: 작품 (a title), 에피소드, 보관함 (the screen of titles), 내 극장, 조직 극장, 플레이리스트, 이어 보기,
  자막, 자막 굽기, 라이브러리 (a folder registered), 색인 and 재색인 (a scan), 업로드, 대사. Its player's play
  modes → 일반 모드, 영화관 모드, 전체 화면; the control between the first two names the mode a press goes to,
  영화관 모드 or 일반 모드. Never 극장 모드, 시어터 모드, 기본 보기, 넓게 보기.
- turn into (a text block's kind) → 종류 변경: 종류 변경, 종류를 변경했습니다, 변경하지 못했습니다; the kinds it
  offers stand on their own words (본문, 제목 1, 글머리 목록, 인용, 코드 블록). Never 서식 변경, 스타일, 종류로
  바꾸기. 변환 is no form of it: that word stands only where a file's format is really converted, as an mp3
  conversion's run names itself.
- a line of a to-do list in a note → 할 일: 할 일, 할 일 목록, 할 일 목록에 할 일을 추가합니다. Never 업무, which is a work of
  일정 관리, nor 작업 or 태스크.
- a code block's language that colours nothing → 일반 텍스트. Never 평문, nor 본문, which is a text block's kind.
- when a note or a database row was made → 만든 날짜, a database's column of it the same; when its words last changed →
  최근 수정, `{time} 수정`, 방금 수정됨. Never 생성 시간, 생성일, 편집됨.
- copy, paste → 복사, 붙여넣기: 복사, 복사했습니다, 클립보드에 복사했습니다, 복사하지 못했습니다, and for a page's
  address 주소 복사, 주소를 복사했습니다, 주소를 복사하지 못했습니다; 붙여넣기, 붙여넣은,
  붙여넣을 링크를 입력해 주세요, 링크를 붙여넣거나 입력해 주세요. Never 카피, 붙이기 or 페이스트 for
  a paste.
- rename → 이름 변경, the act on a menu. Never 이름 바꾸기, 이름 수정, 리네임.
- undo, redo → 실행 취소, 다시 실행: 실행 취소, 다시 실행, 실행 취소로 블록 내용을 되돌릴 수 있습니다. 실행 취소 stands
  whole and is never 취소 alone, which is a dialog's way out. 다시 실행 is also a work order step's run again, each on
  its own screen. Never 되돌리기 or 언두 for undo, 다시 하기 or 재실행 for redo.
- indent, outdent a line → 들여쓰기, 내어쓰기. Never 탭, 오른쪽으로 이동, 왼쪽으로 이동, 내어 쓰기 or 내쓰기.
- align text → 정렬: the menu 정렬, its sides 왼쪽 정렬, 가운데 정렬, 오른쪽 정렬. A list's sort is 정렬 as well
  (정렬, 정렬 추가, `{name} 정렬`), each on its own control. Never 맞춤, 왼쪽 맞춤, 중앙 정렬 or 얼라인.
- the words under a picture or a block → 설명: 설명, 설명을 입력해 주세요, and a card's description the same, 설명
  수정. Never 캡션, the word the video player's line also keeps from subtitles, nor 주석.
- bring files into a note as notes → 가져오기: 가져오기, `노트 {n}개를 가져왔습니다`, 가져오지 못했습니다. Never 임포트, and
  never 불러오기, which is a screen reading what it shows.
- put a file of the reader's into a note → 업로드: 업로드, `{size}보다 작은 파일만 업로드할 수 있습니다` for a file over the
  largest the note takes. Never 올리기, 업로드 한도 or 최대 용량.
- secret, a value a unit reads by its file name → 비밀; the console's store of them, each person's own → 비밀 보관함,
  and one's own → 내 비밀; putting a value in place of the one a name holds → 교체. A unit's and the reader's own
  both stand on 플랫폼's 비밀 보관함 under the same words, the reader's at 나, the administrator's as anyone's; 전체
  keeps no 비밀 보관함 of its own; the store's search 이름으로 찾기, 찾은 비밀 없음. Never 시크릿, 키 보관소, 개인 금고.
- which console sections a unit's people use → 권한, each person's sections 읽기 and 쓰기; the list's search 이름으로 찾기,
  찾은 사람 없음, 사람 없음. Never 역할 for a section, 접근 제어.
- the shape a secret is asked in → 비밀 종류; one of its fields → 항목, its key 키 and its label 이름; fields put
  together by hand → 직접 구성; a field whose value is drawn as dots → 값 숨김; how a field is typed → 입력 (한 줄,
  여러 줄, 파일); an agent asking for a secret → 비밀 요청, and one answered → 저장됨. Never 필드, 마스킹, 템플릿.
- a payment card kept as a secret → 카드: 카드 번호, 유효기간, CVC, 소유자 이름. Never 신용카드 for the kind, 만료일,
  보안 코드, 명의자.
- where a parcel is sent → 배송지: 받는 사람, 전화번호, 우편번호, 주소, 상세 주소. Never 수령인, 수취인, 연락처 for the
  number, 상세주소.
- the secrets the agency's provider tools read, each chosen by name → 공급자 비밀: 공급자 비밀, `<provider>` 결제 카드,
  `<provider>` 로그인 for the account it signs in with, `{kind}` 종류 비밀, 없음 for none. Never 시크릿 설정, 연결된 비밀.
- a provider the owner adds beside the built-in ones → 공급자, marked 직접 추가 and added by 공급자 추가; its form's
  fields 이름, 표시 이름, 프로토콜 (OpenAI 호환, Anthropic), API 키 (with 새 키 입력 for a key typed in the form), 주소 and 모델;
  an address's node → 노드 이름 and its URL → URL; the most requests an address is sent at once → 동시 요청, said
  `동시 요청 2`, and none → 동시 요청 제한 없음 (제한 없음 as a value under the 동시 요청 label). Never 커스텀,
  사용자 정의 or 엔드포인트.
- the hours during which an agent may rest for its provider → 자동 휴식 시간, one window of them added by 자동 휴식 시간 추가
  and shown as `{days} · {starts}~{ends}`, an end on the next day said `다음 날 {ends}`, with 적용할 공급자, 요일, 시작, 끝
  and 기준 시간대 (the IANA zone it is written on), and Korea's clock under it as `한국 시간 …`; none → 등록한 자동 휴식
  시간 없음. A window for all providers → 전체 공급자, with those a person takes none of it for `전체 공급자 · {names}
  제외`. The platform's own list, which the administrator writes → 자동 휴식 시간 (기본값); a person reads each as
  `(기본값)`, and takes them away by provider under 기본값을 사용하지 않을 공급자, 없음 for none.
  Never 피크시간, 피크 타임, 혼잡 시간 or 성수기, and never 공급사; 시간대 alone never names a window.
- what a run goes out on and what pays for it → 공급: the section, tab and pane are 공급; a person's runs go out on
  their 공급원, 개인 공급 and 조직 공급, the list of them headed 공급 순서 and an empty one read as 공급원 없음. Never 조달,
  급전, 리소스 for the thing, and never 소스 for a member of the list.
- a unit's own supply, which its people's runs may take → 조직 공급 (a unit's own keys are API 키 whose 소유자 is the unit); organisation
  supply the platform has not opened → 제공되지 않음, the administrator's opening of it → 이 회사에 조직 공급 제공; the
  monthly cap on organisation credits → 월 상한; the platform's record of credit movements →
  장부. What the units below may do with a setting → 하위 조직, its choice 상위 조직 설정 사용, 하위 조직 변경 허용 or 하위 조직 변경 금지,
  the delegation chain's own words; the platform's own choice of no word → 기본값 사용. Never 소스, 차단.
- where a value comes from, in every setting that can be this level's own or taken from above → this level's own 개별 설정, the
  control that makes it so 개별 설정; one taken from above → 상위 조직 설정 사용, 전역 설정 사용, 조직 설정 사용 or 기본값 사용,
  the value in force after it as `상위 조직 설정 사용 · 허용`. Never 직접 정함, 상위 조직 따름, 상위 조직을 따라, 따로 설정함, 따로 설정, 회사에서 정함.
- which providers and which of their models a unit's people may use → 모델 제공, each provider's row under its own
  label; the models a unit holds back from its people → 제외한 모델, none 없음, one a link above holds back standing
  chosen with 조직에서 관리 · `{unit}` as every decided line does. Never 차단, 금지, 블랙리스트, 제한 모델.
- what the people under a unit may do with personal apps → 개인 앱: 개인 앱 만들기, 네트워크 사용 요청, 비밀 사용 요청,
  공유 대상 (팀, 팀과 상위 조직장, 회사 전체), 공유 버전 승인, 공유 앱 설치; the administrator opening one for a company →
  `이 회사에 {setting} 제공`.
- where a company's artifact documents are kept → 아티팩트 저장: its tab and form; the place → 저장 위치, the local place 이 서버
  and a SharePoint library SharePoint, a following unit's 상위 조직 설정 사용 · `{place}`; SharePoint's settings 사이트 ID, 드라이브 ID, 폴더
  and 토큰 계정, an unnamed account 문서 소유자. Never 스토리지, 보관소.
- the mail servers a node offers its people → 메일 서버: one list, each server's 종류 받는 서버 or 보내는 서버, none 메일 서버
  없음, the add 서버 추가, a row's 수정 and 삭제, the form's title 서버 수정; the form's fields 프로토콜, 호스트, 포트, 보안 (TLS,
  STARTTLS or 암호화 없음), 인증서 이름 and 로그인 방식 (계정 로그인 or 로그인 없음); its check 연결 테스트, saying 연결됨 or 연결
  안 됨; the accounts standing on a server, in its column 계정 수, `{n}`개. Never 수신 서버, 발신 서버, 메일 호스트, 접속 테스트.
- the agents a unit or the platform declares for its people, each person given one of each → 구성원 기본 에이전트,
  its columns 사용 and 구성원 수정 허용, its add 에이전트 추가, none declared 설정한 에이전트 없음. Never 가입 구성, 선언,
  초기 설정, 온보딩, 템플릿. The groups of its settings its people may change, each a switch under 구성원 수정 허용 →
  공급자 · 모델, 켜기·끄기, 시스템 프롬프트, 스킬·MCP and 세션, the column reading 모두, 일부 or 없음; its lock against the
  units below → 하위 조직 잠금, its refusal 상위 조직에서 잠근 역할이라 추가하거나 변경할 수 없습니다. Never 권한 위임
  for them.
- the platform itself as a node of the organisation tree, above every company → 전체. Never 플랫폼 전체, 전체 플랫폼,
  시스템 전체. The reader's own link as a node of the same tree → 나. Never 내 설정, 본인. A link node's settings tree holds only
  the pages that set that link, so no sentence saying a page has nothing to set there stands anywhere on the screen.
- the organisation screen's side tree, of the node's pages of settings → 설정 목록, its search finding none →
  찾은 설정 없음; its branches → 조직, 에이전트, 서비스, 정책; the page of the agent list → 에이전트; the page of what runs go
  out on, the credits, the plans, the providers and the registered models among them → 모델·공급; the page of the mail
  servers and the system mail → 메일. Three pages stand side by side, each of one kind of list: how a person proves who
  they are, the second factor a node's people must hold → 인증, never 보안; the secrets a run may use, the secret
  vault alone → 자격 증명 (the supply logins and keys, 로그인·키, stand on 모델·공급); the rules on the agents — the sign-up supervisors, the declared agents, instructions and permissions and the roles → 에이전트 정책; every rule of who may use what, the models offered, the supply rules, 개인 앱 and 조직 기억 쓰기 권한 among them → 사용 정책. The platform's page of the deploy
  queue's pace and the queue's notices → 배포·알림, never a part of 모델·공급. A page never holds two lists of
  different kinds. The settings dialog keeps the same rule: the account's own settings → 계정; the email's
  verification, the second factor and the devices signed in → 인증; the sign-ins tried → 로그인 기록; the shared
  memories about the reader → 조직에 공유한 내 정보. Never 현황, 묶음 or 그룹 for a branch, nor 탭 for a page.
- the chart page's sections → 조직 구성, where units are added, renamed, moved and deleted (하위 조직 추가, 이름 변경,
  이동, 영구 삭제), and 조직 정보, the unit chosen with its heads and people; a unit whose own heads may edit the units under
  it → 하위 조직 편집 허용, the switch its parent's head or the administrator holds, marked 편집 허용 where the reader
  cannot change it; a reader reaching none → 편집할 수 있는 조직 없음. Never 조직 트리, 권한 위임 for them.
- the person's own agents on the agents page at 나 → 내 에이전트.
- the sidebar's section of what the heads of the organisations set → 조직, its entries the organisation screen's tab
  names; the tab of every setting about the agents of a unit's people → 에이전트. Never 조직 관리, 조직 설정 for the
  section.
- the organisation's instructions every agent of its people follows → 조직 지침, a unit's own text → 지침, none → 지침
  없음, the links above → 상위 조직 지침 `{n}`개가 먼저 적용됩니다. Never 시스템 프롬프트, 규칙, 정책 for them.
- whether an agent keeps its persona, as a unit or a person chooses it → its row 적용 on 플랫폼 and 페르소나 사용 in 설정,
  its choices 페르소나 사용 and 페르소나 없음, a following row saying 상위 조직 설정 사용 · 페르소나 사용 or 상위 조직 설정 사용 · 페르소나 없음.
  Never 페르소나 끄기, 성격 없음.
- a person's own agents, the set their organisation supplies with their own changes over it → 내 에이전트: a seat
  supplied → 제공된 에이전트 · `{unit}`, 제공된 에이전트 · 기본 for the platform's own rule, 제공된 에이전트 · 현재 없음 for one that
  no longer stands; one the person changed → 개별 설정, put back by 되돌리기; one of their own → 직접 추가; a role an
  organisation turned off → 쓸 수 없는 역할; a model their supply cannot run → 공급 없음. Their own instructions → 내 지침,
  for every agent 모든 에이전트. Never 커스텀 에이전트, 개인화, 기본 에이전트 for a supplied one.
- a person's own roles on the roles tab at 나 → 제공된 역할 for the ones supplied, 내 역할 for those they made; a field
  written over a supplied role → the switch 개별 설정, the line naming them `개별 설정 항목: {fields}`, put back by 되돌리기; a supplied
  the switch that keeps a role in use → 사용, a role switched off → 사용 안 함, one a unit turned off → 쓸 수 없는 역할; one their jobs run on → Job 실행에 필요한 역할이라 끌 수 없음; the chain withholding the
  change → 역할 변경 불가 · `{decided}`. Never 커스텀 역할, 개인화, 오버라이드.
- a seat given of a declaration its organisation fixed → 조직에서 고정, after where it came from, or 조직에서 일부 고정 where
  only some groups of its settings are fixed; its refusal
  조직에서 고정한 에이전트라 변경할 수 없습니다. Never 잠김, 읽기 전용.
- what a unit's people may change of the agents it supplies → 개인 설정 허용, its rows 에이전트 추가·끄기, 공급자 · 모델 선택,
  내 지침 and 스킬·MCP, each 상위 조직 설정 사용, 허용 or 허용 안 함. Never 권한 위임, 사용자 설정 허용.
- whether a unit's people add and change repositories → 저장소 관리, its choices 상위 조직 설정 사용, 허용, 허용 안 함; the repositories
  a unit owns → 조직 저장소, 조직 저장소 추가, 조직 저장소 없음. Never 레포 권한.
- a setting a unit above or the platform decided or locks, wherever a lock or a decision shows — a person's own row, a
  unit's, a company's — → 조직에서 관리 · `{unit}`, 조직에서 관리 where no unit is named, 플랫폼에서 관리 for the platform;
  its state → 켜짐 or 꺼짐. 조직에서 관리 is the one word. Never 관리자 지정, 강제됨, 상위 조직에서 잠금, 조직에서 잠금, 조직이 정함, 전역 설정으로 정함.
- the guided first run, a step at a time, before a person's supervisor can answer them → 시작 안내, opened again from 계정 by
  시작 안내 다시 보기; its steps 환영, 공급, 공급자, 연결, 연결 시험, 기기, 첫 대화, and the administrator's 플랫폼 공급,
  기본 모델, 회사 이름; its way in from the join page where their own supply comes first 로그인하고 설정하기; putting a
  step off 나중에, taking it now 지금 설정; a source that answered 연결됨. Never 온보딩, 튜토리얼, 마법사.
- what a provider, an account or a slot has left of its limits → 남은 사용량: its windows 세션 and 주간, each as
  `{share}%` with `{time} 초기화` for how long is left until it resets and 초기화 지남 once past; a balance 잔액 with
  `{wait} 전` for when it was read; a request allowance 하루 요청 or 무료 모델 요청 as `{left} / {limit} 남음`; and
  읽은 사용량 없음 where nothing is read. No account or slot is marked 사용 중. Never 잔여량, 쿼터, 한도 잔량, 리셋.
- an address a person adds whose usage the agency reads in its fixed form, shown in the usage popover to that person
  alone → 사용량 항목: 사용량 항목, 사용량 항목 추가, 사용량 항목 편집, 사용량 항목을 삭제할까요, 등록한 사용량 항목 없음; its
  fields 이름, 주소 and 비밀, and 사용 for its switch; a meter as `{amount} 남음`, or `{amount} 사용` where it states
  nothing left, with `{used} / {limit} 사용` and `{time} 초기화` under it; its state 꺼짐, 아직 읽지 않음 or `불러오지 못함 ·
  {ago} 전`. Never 소스, 커스텀 사용량, 외부 사용량, API.
- the isolation node a person's own Claude login runs on → 로그인을 실행할 서버 공간: 서버 공간을 아직 준비하고 있습니다, 서버
  공간에 연결할 수 없습니다; a member's choice of that login → 내 Claude 계정으로 로그인. Never 기기 or 내 PC, which is the
  person's own machine, nor 격리 노드 to its person.
- the paid standing of organisation supply and its use → 크레딧: 잔액, 이번 달 사용량, 크레딧을 부여하다 and its noun
  부여, the record of movements 장부 and of the grants and changes 감사 기록, the platform's numbers under 크레딧 설정 —
  the fixed conversion 전환율 and the unit a reservation opens and grows at 예약 크레딧. The movements the 장부 keeps
  are spoken 부여, 소비, 예약, 사용, 환불 and 차감, and the acts the 감사 기록 keeps 부여 and 설정 (정책 and 플랜 in older
  entries); an owner the
  장부 names stands as 사용자 or 조직 beside their number. Never 포인트, 머니, 잔고, 결제 for
  credits — payments are off and 결제 is one — and never 이력 for the audit.
- whether supply limits answer at all → 공급 제한 적용: on and off as 켜짐 and 꺼짐 on the switch; the switch off
  records use but stops nothing. Never 강제, 활성화.
- a person's own road to a provider → 공급자 (its product's own name, `Claude` and the rest, written as the
  provider writes it), one key of it API 키, one sign-in of it 구독 로그인; what a row says of their standing is
  사용 가능, 사용량 모두 소진, 잔액 없음, 로그인 필요, 키 거부됨 or 꺼짐 alone, with 무료 모델은 사용 가능 under 잔액 없음
  where free-model requests are left. The key's secret is chosen as a 이름 and the value
  never shows, as the secret store words it.
- one Claude login, numbered within the account that owns it → `Claude {number}번 계정`: the label of its row, the
  name of its controls and its dialogs, all alike, the count running over that account's own logins from 01. Where
  the provider's name stands beside it — the title bar, the usage panel and its hint — it is `{number}번 계정`
  alone, as in `Claude Code · 01번 계정`. A login whose name numbers nothing, a name its owner gave, and one whose
  owning account the screen is not told, stands under the name it holds. Never the number the agency put in its name
  (`claude-03`), which counts other accounts' logins among them; the stored name, its id and its credential path stand
  only where the account itself is edited by the administrator. A person gives their own login a name from its menu
  with 이름 변경.
- the table of every subscription login and API key → 로그인·키, its add 로그인·키 추가 and its empty state 로그인·키
  없음; its kinds 구독 로그인 and API 키; a road's choice of one → 계정·키, its choices grouped under their owner 나, 조직
  or `조직 · {name}` and 소유자 없음. A key reads by its secret's name, and one whose secret the reader is not told as
  `{provider} API 키 {place}`, or `API 키 {place}` beside a road that names its provider; one the person's supply order
  keeps them off → `{source} 꺼짐` (조직 공급 꺼짐). Never 공급 로그인, 공급 키 or AI 계정·키.
- whom a Claude account belongs to → 소유: a person's, or a unit's reading 조직 · {name}; the edit box's unit choice is
  소속 조직 없음, which leaves it its person's own, or a unit's path. Something no person and no unit owns reads 소유자
  없음. A person's Anthropic API key is an API 키 under the provider Claude (Anthropic API 키). Never 공용, 대여, 공유
  or 할당 for either.
- whether the people below may run on their own supply beside their organisation's → 개인 공급 사용, under the group
  개인 공급, its choices 허용, 금지 (the organisation's supply alone) and 개인 공급만, a unit's own choice to follow the links above
  상위 조직 설정 사용 · {rule}. Never 개인 계정 for it: a person's own road is 공급자, its key API 키.
- retire, take down → 보관; bringing one back → 복원. Switching a piece in or out of use → 켜기, 끄기.
  Never 내리기, 올리기.
- fold (a work order) → 종료. 접기 is only ever a panel folding away, and is written as below.
- file, stand up (an item) → 만들기: 항목 만들기, 만든 항목, 만들지 못했습니다. Never 세우기, 올리기.
- ask (a job's question) → 질문, 질문하다: Job의 질문, and 질문 #{number} for one asked with no item; answering it →
  답하기, {number}번으로 답을 보냈습니다, 이대로 답을 보냈습니다, 답을 보내지 못했습니다; none left → 답변할 질문이
  없습니다. Never 물다, 물어본 것, 묻기, nor 응답 for the answer.
- the person a job's question is put to, where it names the account that answers it → 답할 사람: 답할 사람: {name},
  and 이름 없는 계정 where the account has no name to show. Never 수신자, 응답자, 결재자.
- a TODO item whose job waits on a question put to the owner → 답변 대기: the chip on its row and in the opened item,
  and the choice of the TODO filter's 질문 condition; the head's count pressed → 답변 대기 항목만 보기. Never 질문에
  답을 기다리는 중, 결정 대기, which reads as 대기 at a glance, nor 응답 대기.
- a check left to the reader on an item whose work is done, in the side panel's notices tab → 확인: the heading 확인,
  marking it done → 확인 완료 (#{number} 확인 완료 read aloud), 확인 완료로 바꾸지 못했습니다; its number → 확인 #{number},
  the item's own. Never 검수, which is a job review's, nor 체크.
- marking every check in that tab done at once → 모두 확인 완료: the button 모두 확인 완료, and 확인 항목 {n}개를 확인
  완료로 변경했습니다 once done, 모두 확인 완료로 바꾸지 못했습니다 where it could not be written. Never 일괄 확인 or 전체 확인.
- replying to a notice in the side panel's notices tab → 답하기 (질문 #{number}에 답하기, 확인 #{number}에 답하기 read
  aloud); the line it puts at the head of the box → [알림 질문 #{number}], [알림 확인 #{number}]. Never 회신 or 응답.
- marking every notice in the side panel's notices tab as read → 모두 읽음: the button 모두 읽음, and 알림 {n}개를
  읽음으로 표시했습니다 once done, 알림을 읽음으로 표시하지 못했습니다 where it could not be kept. Reading only takes a
  notice out of the count; it stays in the list. Never 전체 읽음, 일괄 읽음 or 모두 확인, which is 확인 완료's.
- marking a notice in the side panel's notices tab as important → 중요 표시: the star 중요 표시, the mark a system
  notice always carries 중요, and 중요 표시를 저장하지 못했습니다 where it could not be kept. Never 별표, 즐겨찾기 or 고정.
- the push kind of the system's news, a login to sign in again → 시스템 알림: the switch 시스템 알림, the notification's
  title 중요 · 시스템 알림. Never 시스템 메시지 or 경고.
- what the system itself tells in that tab → 시스템: the heading 시스템, `{name} 로그인이 {time} 만료됩니다` or 로그인이
  만료되었습니다 of a Claude account, its token for the work nodes → 노드용 토큰, the command shown → 서버에서 실행할 명령
  with 명령 복사 and 명령을 복사했습니다, and the way to the accounts → 계정 화면 열기. Never 호스트 or 갱신.
- the answer a job would take by itself → 추천: (추천) before the choice it names, 추천 {number}번, and 추천 답 for words
  the choices do not hold; a question its recommendation settled when its time ran out → 시간 초과 · 추천 답으로 결정,
  and one about to be → 시간 초과 · 추천 {number}번으로 결정; one only a person settles, with no recommendation or no due
  time → 직접 답변 필요. Never 권장, 제안, 무응답.
- download → 다운로드: 다운로드, {name} 다운로드, 다운로드 주소, `{name} 파일을 다운로드하지 못했습니다`. Never 내려받기. This is the owner's own choice of
  the word.
- volume → 볼륨; mute, unmute → 음소거, 음소거 해제: 음소거됨, 음소거 해제됨, 볼륨 {n}%; a mute that holds this device
  alone → 이 기기 음소거, 이 기기 음소거 해제. Never 무음, 소리 끄기, 이 기기에서만 음소거.
- a video player's controls → 전체 화면, 전체 화면 종료; 재생 속도, 속도 {speed}, and the normal speed `{speed} 보통`;
  자막, 자막 {name}, 자막 꺼짐, with 꺼짐 as the choice of none; 화면 회전, {degrees}도 회전됨; a skip → {n}초 앞으로,
  {n}초 뒤로; 밝기 {n}%; the player itself → 플레이어. Never 풀스크린, 배속 for the setting, 캡션 for subtitles,
  돌리기, 건너뛰기.
- machine → 기기: 이 기기, 기기 여유, 기기 이름. An account bound to a machine → 기기 연결: 기기 연결, 다른 기기로
  연결, 기기 연결 해제, 연결됨, 연결 대기 중. Never 기계, and never 바인딩, 묶기 or 풀기 for the binding. A machine
  several accounts own together, each with a workplace of its own → 공동 소유 기기: 공동 소유 기기, 공동 소유, 공동 소유
  해제; the choice made as a machine is connected → 여러 계정이 공동 소유하는 기기. Never 공유 기기, 공유 or 함께 쓰는
  기기 for it: 공유 stays for a thing shared with others, and a node no account owns is the platform's. Never 공용 기기,
  같이 쓰기. The machine an account's runs stand on first → 기본 노드: 기본 노드, 기본 노드로 지정. Never 대표 기기, 주
  기기, 메인 노드. An invited account asking to share the PC that
  already has an agent → 이 PC를 다른 계정과 공동 소유하기, 공동 소유 요청, 기기 공동 소유 요청; deciding it → 승인, 거절. A machine the hub holds that agency has not yet
  taken as the account's node → 연결 확인 중. An account designated onto a further machine beside its own → 추가 연결:
  추가 연결된 기기, 추가 연결, 추가 연결 해제; the machine added is named by its node's name → 노드 이름; the machine
  agency records as an account's own → 본인 기기. The machine an approval connects → 연결할 기기;
  when the account was connected to it → 연결한 날짜; how its program is connected → 연결 방식, 데스크탑 앱 or
  설치형 프로그램 for one installed by its command; the machines in a person's own settings → 설정의 기기, listed with
  the host and PC beside each, the act on a line → 기본 노드로 지정, 이름 변경, 연결 해제 (추가 연결 해제 for a node
  beside the account's own); a PC added by one command → 노드 추가, asked its 노드 이름 before the command is given →
  명령 받기. Never 에이전트 for the installed program, which stays a role's seat, nor 페어링 날짜 or 설치 방식, nor
  기본 기기 or 삭제 for the default and the taking away.
- a node, one machine of the node service's list → 노드: 노드, 노드 삭제, 노드 없음, 찾은 노드 없음. Whether it is the platform's or a
  person's → 소유: 공용 노드, 개인 노드, 공용, 개인, 소유 변경; the account a personal node belongs to → 소유 계정, 계정 없음,
  알 수 없는 계정 {id}. A PC several accounts own together, a 공동 소유 기기 above, is a 개인 노드. Never 공유 노드, 공유 PC, 플랫폼 노드 or
  사설 노드 for either. Its last check → 상태: 연결됨, 연결 끊김, 인증 실패, 호스트 키 불일치, 연결할 수 없음, 오류, 확인 전;
  how it is reached → 연결 방식: SSH, Jake. A personal node the monitor reads names its owner on its tile and in
  its system card's 소유 → 개인 노드 · {name}, and 개인 노드 alone where the reader cannot read the name. A personal
  node the monitor does not read says on its screen 개인 노드는 모니터링하지 않습니다.
- the node a messenger account signed in on a PC connects from, in 메신저 계정 → 연결할 노드: `{service}에 연결할 노드`, the
  reader's own 기본 노드 marked `{node} (기본값)` as every default value is; a reader who reaches one, offered no
  choice → `{node}에서 연결합니다`; a reader who reaches none → 연결할 노드가 없습니다. A node an account names that the
  reader no longer reaches → 사용할 수 없는 노드: `{node} (사용할 수 없음)` in the choice, `{node} 노드는 더 이상 사용할
  수 없습니다.` above it; nodes that could not be read → 노드 목록을 불러오지 못했습니다. Never 접속 기기 or 연결 PC, and never
  연결할 수 없음 for a node no longer reached, which is a node's state.
- the fields a person's own messenger account signs in with, asked in 메신저 계정 → 로그인 계정(이메일), 비밀번호,
  전화번호(국가 번호 포함), 로그인 코드, and 토큰 for a service that asks for one; 비밀번호 and 토큰 are masked. A kept
  sign-in says 로그인 정보가 내 비밀 보관함에 저장되어 있습니다 and 변경할 항목만 입력하면 나머지는 그대로 유지됩니다. Where the service's
  terms forbid running an account by program, the line above the fields says so, that it can end the account, and that
  connecting it is the reader's own decision; a second sign-in step is 2단계 인증 and a confirmation of a new place
  새 위치 로그인 확인. Never 계정 열쇠, API 키, 시크릿 키, 인증 번호, nor 봇 토큰, which names the supervisor's own secret.
- the nodes an organisation unit holds, for its people to be designated onto → 조직 노드: 조직 노드, 조직 노드 없음, 노드
  추가, `{name} 노드 제거`. Never 부서 노드, 팀 노드, 조직 기기.
- the machines of the people of an organisation unit, read-only beside its nodes → 구성원 기기: 구성원 기기, 구성원 기기 없음, 구성원 기기를 볼 권한이 없습니다.
  Never 부서원 기기, 팀원 기기, 조직 기기.
- the console's desktop app → 데스크탑 앱; a PC joining an account as its node by signing in on the app → 앱에서
  로그인: 앱에서 로그인, 다시 로그인, 다른 계정으로 로그인, 연결하는 중, 연결됨; what the app asks the console for
  until somebody signs in → 연결 요청; the name a node of such a PC is shown by → 컴퓨터 이름, the PC's own. The app's
  own window → 앱 창. Never 데스크탑, 페어링, 연결 코드, nor 승인 or 허용 for a PC joining, nor 타이틀 바 or 창 제목.
- the app's download page → 데스크탑 앱: a version published → 버전, when it was → 공개일, none yet → 공개된 버전 없음;
  an installer → 설치 파일, or its format's own name, AppImage, deb 패키지; a file's size → 크기, written `{size}
  ({bytes}바이트)`; its digest → SHA-256; the steps of using it → 사용 방법. A warning Windows shows is named by the
  words Windows itself shows: Windows의 PC 보호, 추가 정보, 실행. Never 인스톨러, 셋업 파일, 릴리스, 배포일 or 해시값.
- the join page's two ways to connect the machine → 데스크탑 앱으로 시작 and jake 명령으로 시작, as tabs; their steps →
  앱 다운로드, 앱 열기, 앱에서 로그인; an installer offered by its platform →
  `{platform} {format}`, as `Windows 설치 파일`. The installed program on the desktop app's own page → 설치된 jake, and
  moving to the app's own agent → 내장 에이전트로 전환. Never 설치 프로그램으로 시작, 커맨드, 페어링 or 바꾸기.
- the app's own settings, in the console's settings → 데스크탑, the section's name, as the owner named it: its switches
  are 잠금 중 원격 제어 유지, 창을 닫으면 트레이로 이동, 로그인할 때 시작, 트레이에서 시작 and 절전 모드 방지, the app's
  tray → 트레이 and its file → 설정 파일. Never 데탑, 시스템 트레이, 알림 영역 or 슬립.
- the update the desktop app has downloaded and keeps, offered in its 제목 표시줄 → 업데이트 있음, its tooltip
  `{version} 버전을 설치하고 앱을 다시 시작합니다.`, and while it installs → 업데이트하는 중. Never 업데이트 가능, 새 버전
  있음 or 재시작.
- the console's way to open one more 앱 창, in its 제목 표시줄 and the app's tray → 새 창, its tooltip naming it with
  the keys that press it. Never 새 윈도우, 팝업 창 or 별도 창.
- the deployment the desktop app connects to → BMO 서버, its console's address → BMO 서버 주소; changing it →
  서버 변경, in the tray and as the form's title, 변경 on the settings row; the app starting again on the new one →
  앱을 다시 시작합니다. Never 콘솔 주소, 호스트, 서버 바꾸기 or 재시작.
- where the desktop app's updates come from → 업데이트 채널: the set's releases → 안정판, `안정판 (기본값)` among the
  choices; the alphas, betas and release candidates as well → 프리뷰, and what it takes → 안정판보다 먼저 공개하는
  버전; the day's build between them → 나이틀리, as the owner named it; what a nightly is → 매일 만드는 빌드. Never
  정식판, 베타, 미리보기, 개발판, 스테이블 or 릴리스 채널 for the channel. A preview build offered for download where
  no stable one is published → 베타, beside its version, as the owner named it.
- the app's window controls the console draws → 최소화, 최대화, 이전 크기로 (restoring a maximised window, as Windows
  says it) and 닫기. Never 최대화 해제, 복원, 창 닫기 or 종료, which is quitting the app.
- the largest file a place takes, which a room's chat service or the agency declares → 보낼 수 있는 크기: in the
  box `{by}에서 보낼 수 있는 크기({limit})보다 큰 파일이라 첨부하지 않았습니다`, the file named beneath it; for a send
  `{name} 파일이 {by}에서 보낼 수 있는 크기({limit})보다 커서 보내지 않았습니다`; with no chat service named, 이 방에서
  보낼 수 있는 크기. Never 용량 제한, 업로드 한도, 최대 용량, 너무 큽니다.
- render → 렌더링: 렌더링하지 않는 기간. Never 그리다.
- message, words → 메시지: 메시지를 보내다, 보낼 메시지. A conversation is 대화, an instruction added
  to an item is 지시. Never 말, 할 말, 이야기, 말을 걸다.
- the top of a room's line → 대화의 처음입니다 where the oldest message is the conversation's start; where a chat
  service reads the room's past back, `{service}에서 받은 대화는 여기부터입니다`. Never 불러올 대화 없음, 끝, or a
  sentence about why the older lines are missing.
- filter, sift → 필터. Never 거르기.
- page → 페이지. Never 쪽.
- table → 테이블; row → 행; cell → 셀; query → 쿼리, wherever the text is about a database: `행 {n}개를 클립보드에
  복사했습니다`, `셀 {n}개를 클립보드에 복사했습니다`. Never 표, 줄, 칸, 질의.
- a row's place in an order, and the handle at its left that changes it → 순서 변경: `{name} 순서 변경` as the handle's
  name, naming the row it carries; the keys that carry it stand marked in its tooltip, as every key-marked control
  has them. Never 정렬, which is putting a whole list in order by one of its columns.
- default → 기본값, standing only as the mark after the default value (above). Never 처음 값.
- a value standing alone in a table's cell or in a name and value list → 없음 where none is set, 해당 없음 where the row
  cannot have one, 확인 전 where it has not been read; a moment that was never recorded → 기록 없음. A line of words leaves
  out a part it does not have, and no dash stands between words or in a sentence. Never `—` alone, 미설정, N/A or a
  hyphen for an empty cell.
- section → 섹션. Never 구역.
- the tabs a long dialog is parted into → 기본 (what names the thing), 기본 정보, 연락처, 기능·스킬, 스킬·MCP, 프롬프트,
  노드, 문서·지침, 모델, 주소·모델, 파일, 생성 설정, 기기, 설치, 추가 연결, 서버, 보안·로그인, 수집 대상, 조건·주기, 구조,
  실행 조건, 세션 기록. Never 일반 for 기본 in a new dialog, nor 고급 or 기타 for a tab that can be named by what it holds.
- reading a list, a region or a screen again, the button and the act → 새로고침, written as one word. Never 다시 읽기,
  새로 고침, 다시 불러오기.
- organisation → 조직: 조직, 같은 조직, 조직 이름; the side list a screen chooses one from, the 조직 screen's and every
  unit's screen's alike → 조직 목록, its search finding none → 찾은 조직 없음, a reader with none to set → 설정할 조직 없음, and its add for a new company → 회사 추가.
  Never 단체, 기관.
- an organisation unit, one of the tree a deployment's people stand in → 조직: 조직 추가, 상위 조직, 하위 조직; the
  tree of them → 조직도; a unit at the tree's top → 회사, a new one 새 회사. Never 단위, the English unit's twin.
- a unit's head → 조직장: 조직장 지정, 조직장 해제. Never 장 alone, 책임자.
- whoever governs a room (its leader, a 조직장 above the leader, the administrator in a platform room) → 이 방을
  관리하는 사람; a refusal for anyone else → 이 방을 관리하는 사람만 할 수 있습니다. Never 방장, 리더, 소유자.
- the one view a room's name opens, of what the room is and what it holds → 방 정보; its tabs → 대화상대, 미디어,
  파일, 링크, 음악, 음성, 상황, 세션 정보, 채팅 서비스. Never 방 설정, 채팅방 정보, 방 서랍.
- why a supervisor with no bot account in a room cannot answer it in the person's account, said once on 대화상대 추가 →
  one line naming the chat service: {service}에서 내 계정으로 보낼 수 없어서, 이 방에 봇 계정이 없는 감독관은 답할 수 없습니다, or
  {service}에서 이 방은 내 계정으로 읽기만 하는 방이라, …. Never 기록 전용.
- a room's switch that lets supervisors answer it in a person's own messenger account, set on 방 정보's 대화상대 tab by
  whoever governs the room → 아바타 모드, its line under it 켜면 감독관이 내 계정으로 이 방에 답합니다. 끄면 봇 계정으로만
  답합니다.; a write that fails → 아바타 모드를 켜거나 끄지 못했습니다. 아바타 here is the owner's own word for answering
  in a person's account and never a picture, which stays 사진 (below). Where it is off, a supervisor with no bot account in
  the room says why on its row in 대화상대, 아바타 모드가 꺼져 있어서 답할 수 없습니다., and the 대화상대 추가 line is 아바타 모드가
  꺼져 있어서, 이 방에 봇 계정이 없는 감독관은 답할 수 없습니다.
- who may call their own supervisor into a room is no setting: every member may, so no screen names a 호출 권한 or 호출
  허용. Letting a member in that fails to give that right → 이 방에서 자기 감독관을 부를 수 있게 하지 못했습니다. The
  supervisors a room names (부를 수 있는 감독관 above) are the room's choice of agents, never a person's right, and they
  are never worded as 권한.
- a room's chat service, fixed as the room is added → 채팅 서비스는 방을 추가할 때 정해지고, 그 뒤로는 바꿀 수
  없습니다. Never a switch or 켜기/끄기 for a chat service in 방 정보.
- a chat service's room already held, in the list a room is added from → 이미 추가한 방 where it was added, 이미 있는
  방 where the console holds it otherwise.
- a message a room's messenger did not take, though the record keeps it → `<chat service>`에 보내지 못함, 메신저에 보내지
  못함 where none carries the room, `<chat service>`에 보내졌는지 알 수 없음 where the send may have gone; an act on a message it did not take → `<chat service>`에는 반영하지 못했습니다.; why →
  one short sentence about the messenger: 읽기만 할 수 있는 방입니다., 내 메신저 계정으로 지금 보낼 수 없습니다., 메신저가
  거부했습니다. where the pack has no word for it. The account's line says it cannot send now, never that it is
  disconnected: an account stands ready and is refused all the same, its compose box holding the person's own
  draft. What a person's own client page answers is said under words of its own, keyed to the service beside the
  code, since the page's states share codes no other messenger's words would tell truly: the held box says its
  own writing or the person's draft stands in the 입력창 and to clear it, a room the account cannot send into,
  its 대화 unopened or its box not taking the words, says the message did not go, to try again and, where it
  goes on, to open the room's 대화 on the account and look at its 입력창, and a send the page could not prove
  says to look in the chat before sending again. Each names what to do and none claims a disconnection; every
  other service keeps the common words.
  Never 전달 실패, 전송 실패, 미전송.
- a message a room's messenger did not take that is being tried again without its writer → 다시 보내는 중; the press
  that sends it again → 다시 보내기; a send that got no answer → 보내졌는지 확인하지 못했습니다. 이미 보내졌을 수
  있으니 메신저에서 먼저 확인해 주세요. Never 재전송, 재시도.
- a message a chat service took while leaving some of its files out → `<chat service>`에 일부만 보내짐, with
  메시지는 보냈지만 일부 파일은 함께 보내지 못했습니다. under it, and which files did not go named beneath that:
  보내지 못한 파일: {names}, each file by its own name with its size beside it, and the rest of a long set counted as
  외 {n}개. Never 일부 전송 실패, and never a list of paths or of the service's own sentences.
- the mark beside a sent message of one's own → 보냄; once its chat services tell that someone other than its sender
  read it, the check turns green and says how many → `{n}명 읽음`. A messenger that tells no reads leaves it 보냄.
  Never 읽혀짐, 열람, 확인함, 수신 확인.
- a chat road a room is on, as 채팅 서비스 and the console name it → the receiver's own record 대화 기록, each chat
  service by its exact official name in that language (Telegram, 카카오톡, Microsoft Teams, Discord), never a nickname
  such as 팀즈, and one the pack has no name for →
  메신저 ({key}). Never 이 방의 기록 for the record, and never the receiver's English label.
- a code a unit gives that the pack has no word for → the generic word for its sort: a verdict's stage 기타 단계, an
  outcome 기타 결과, a draft row's kind 기타 기록, a quiet instruction's sort 기타 지시, a role's bundle 기타 기능 묶음;
  a removal's warning of another code 확인 사항이 하나 더 있습니다, and a file refused for another reason 「{name} 파일을
  보내지 못했습니다.」. Never the code itself, and never the unit's English sentence.
- what a room's messages carried, collected by kind in 방 정보 → the pictures and videos together 미디어, a file that is no
  picture, video or sound 파일, a web address the words hold 링크, a sound that is no voice note 음악, voice notes 음성
  as the tab and 음성 메시지 for one; a tab with none → 미디어 없음, 파일 없음, 링크 없음, 음악 없음, 음성 메시지 없음; a
  read refused → 미디어를 불러오지 못했습니다 and the like. Never 갤러리 or 앨범 for 미디어 (앨범 is one send's pictures),
  첨부파일, 오디오, 사운드, 녹음.
- the people of a room, the accounts let into it and the people its chat service reads → 대화상대: 대화상대,
  대화상대 없음, 대화상대를 불러오지 못했습니다, 채팅 서비스에서 이 방의 대화상대를 불러오지 못했습니다; a room with none
  says why under 대화상대 없음, 채팅 서비스가 없는 방입니다 or 채팅 서비스가 대화상대 목록을 제공하지 않습니다. Never 멤버,
  참여자, 인원, and never 구성원, which is a unit's people; a member the account service knows as an account → 콘솔
  사용자.
- whether a person is reachable now → 접속 상태: 온라인, 자리 비움, and for one who is not here the last moment seen,
  최근 접속 {time} 전; several people's → 온라인 {n}명; the account's switch to show it → 접속 상태 공개. Nobody is
  ever written offline: one who is not here is drawn as nothing. Never 접속 중, 부재 중, 마지막 접속, which stays the
  users tab's never-word for a sign-in.
- somebody writing in a room now, or an agent answering a turn there → 입력 중: 입력 중… after the writers' faces,
  and every writer named before it, `{names} 입력 중…`, the names joined by a comma; a writer the room names nobody
  for is 누군가 among them. An agent answering a running turn is a writer there too, behind the people writing,
  under the same name and face its answer wears. Never 타이핑 중, 작성 중, 쓰는 중, and never a count of people in
  place of their names.
- letting an account into a room → 대화상대 추가: 대화상대 추가, 추가했습니다, 추가하지 못했습니다; two people at once →
  `{first}님, {second}님을 대화상대로 추가했습니다`, more at once → `{name}님 외 {n}명을 대화상대로 추가했습니다`, an organisation's people → `{unit}을(를) 대화상대로 추가했습니다`, the particle the name's last sound takes; the
  picker's field that finds them, organisations and supervisors among them → 대화상대, 이름·조직·감독관으로 찾기. Never 초대, which is the link that makes an account,
  nor 들이기, 입장, and never 일괄 추가 or 단체 초대 for letting several in.
- a person coming into a room by themselves, as a chat service tells it → 들어오기: `{names}이 들어왔습니다`, every
  person named as `{name}님` and the names joined by a comma, `{first}님, {second}님이 들어왔습니다`; people another
  brought in → `{by}님이 {first}님, {second}님을 대화상대로 추가했습니다`, as letting an account in reads. Never 입장, 참여,
  가입, and never a count of people in place of their names.
- taking a member out of a room → 내보내기: 내보내기, 내보냈습니다, 내보내지 못했습니다; a member taking themselves
  out → 나가기: 나가기, 나갈까요, 나갔습니다, 나가지 못했습니다. Never 강퇴, 추방, 퇴장, and never 삭제 for
  leaving, which takes nothing of the room away.
- a member's messages held back from waking a supervisor in the room → 이 사용자 메시지에 자동 응답 안 함: the switch
  wears 이 사용자 메시지에 자동 응답 안 함 and is named for the member `{name}님 메시지에 자동 응답 안 함`; the
  setting is 자동 응답 설정 (변경하지 못했습니다 in every inflection). Never 음소거, which
  is the volume word, nor 무시, 차단, 잠금, never 깨우지 않기, and never 권한, which named the rights this switch replaced. The stage 깨우기 조건 재작성 and the tool 깨우기 예약 keep their names.
- a supervisor standing in a room's list of 대화상대 → its row marked 감독관; whether it answers the room → the switch
  메시지에 응답하기, named for the supervisor `{name} 메시지에 응답하기`, standing on its row in place of 이 사용자
  메시지에 자동 응답 안 함. A row never says which account it answers in.
- whether the messages of a room never registered are kept → 기록 for the choice and 저장 for the state, its group
  대화 기록, the room 등록하지 않은 방, a room's own choice 서비스 설정 사용, 저장 or 저장 안 함 behind the settings
  icon named 설정; a room the reader's own messenger account does not list → 내 메신저 계정에 없는 방입니다, and a
  service they set no account on → `{service}에 설정된 메신저 계정이 없습니다`. Never 보관 or 수집 for it.
- the sidebar's one entry that brings a room in, however the reader may → 새 채팅. Its menu names each way by what it
  brings: a room added from a chat service → 채팅 서비스 방 추가, its dialog 방 추가; a group room opened in the console →
  콘솔 방 만들기. Never 새 방, 대화 시작, 방 가져오기.
- opening a group room in the console → 방 만들기: 방 만들기, 방 이름, 만들기. Never 방 개설, 방 생성, 방 열기.
- the people standing in a unit → 구성원: 구성원 추가, 구성원 n명. Never 배치 for placing a person in a unit.
- people moved into another unit in one act → 조직 이동: 조직 이동, 이동할 조직, 이동. Never 옮기기, 발령 or 배치 for
  people; a unit moved under another parent is still 옮기다.
- a person's place in the unit they stand in, on the organisation chart → 역할, its values 조직장 and 구성원.
  Everywhere else 역할 is an agent's role (below).
- what an act will write, shown before it is written → 미리 보기; a row the act leaves as it stands → 변경 없음.
  Never 사전 확인, 변화 없음.
- the screen of the platform's own settings and the organisations and the people in them → 플랫폼; the
  dialog of what a person sets for themselves → 설정. Never 조직, 플랫폼 설정, 조직 설정, 관리자 or 관리자 설정 for the
  screen.
- the sidebar's sections of screens: what the administrator keeps the deployment running with, and the 플랫폼
  screen among it → 시스템 서비스; every other screen → 애플리케이션. Never 앱, 어플리케이션, 관리자 서비스, 관리
  서비스 or 관리자 메뉴.
- the person who administers the whole platform → 플랫폼 관리자: 플랫폼 관리자만 할 수 있습니다, 플랫폼 관리자나
  조직장만, 플랫폼 관리자에게 알려 주세요. Never 관리자 alone, which a reader cannot tell from a unit's 조직장; 관리자
  stays only where it names something else, as a service manager (서비스 관리자).
- the account on a chat service a contact listing and a started conversation are for → 계정: 내 계정, 채팅 서비스
  계정, 내 계정 연락처, 채팅 서비스 계정 연락처. Never 어카운트, 아이디.
- a chat service searched by a name for people beyond the account's contacts → 찾기: `{service}에서 찾기`, `{service}에서
  찾은 사람`, `{service}에서 찾는 중`, a search that found nobody `{service}에서도 찾은 사람이 없습니다.`; a search that did not go
  through says so as the people tab's does, `채팅 서비스에서 사람을 검색하지 못했습니다.`, never with 찾지 못했습니다,
  which reads as nobody found; a person found, chosen for a one-to-one → 이 사람과 일대일 대화를 시작합니다. Never
  디렉터리 검색, 전체 검색, 결과 없음.
- the organisation screen's tab where accounts are looked up across companies → 사용자: 사용자, 사용자 없음, 사용자를
  선택해 주세요, 찾은 사용자 {n}명; where an account stands → 상태: 활성, 기기 연결 대기, 탈퇴; when it was made → 만든
  날짜; when it last signed in → 최근 로그인; a person's latest runs → 최근 활동; the menu of what may be done for one →
  관리, its acts 조직 이동, 기기 연결, 프로필 변경, 감독관 설정 권한, 탈퇴 처리; one person's tabs → 계정, 조직, 권한, 감독관 and
  활동, 조직 holding the groups 소속, 겸직 and 이력, and 활동 holding their rooms, agents, sessions and latest runs; the tab of a
  person's machines → 기기, saying 기기 없음 where none stands.
  Never 회원, 계정 목록, 마지막 접속, 활동 내역.
- a person in the console's directory → 사람: 사람, 같은 조직의 사람. Never 사용자 for a person found by search; 사용자 stays for a login or an account.
- the name people read a person by → 이름: 이름, 이름을 입력해 주세요. The sign-in name is 아이디. A screen names a person
  by their 이름 and shows the 아이디 only where no 이름 stands or where the sign-in itself is meant. Never 실명, 성명,
  표시 이름 or 닉네임.
- what another person shared with the reader → 공유받은 항목: 공유받은 항목, 공유받은 항목 없음; the person who
  shared it → 공유한 사람: 공유한 사람, 공유한 사람: {name}. Never 공유된 항목, 받은 공유.
- the people a thing is shared with → 공유 대상: 공유 대상, 공유 대상 없음. Never 공유한 사람, which is the
  sharer, nor 공유받은 사람.
- read-only, what the reader may read and never change → 읽기 전용. Never 읽기만 가능, 열람 전용.
- permission → 권한: 권한, 권한이 있습니다, 권한이 없습니다. Never 허가, 접근 권한.
- account service, the service that keeps the accounts and answers who may do what → 계정 서비스: 계정 서비스가
  응답하지 않아. Never 어카운트 서비스.
- a service's screen the console reads but cannot open → 콘솔과 버전이 맞지 않아 열 수 없습니다; its notice to an
  administrator → `{screen} 화면을 콘솔이 열 수 없습니다.` with what the console lacks. Never 서비스가 응답하지
  않습니다 for it, which is a service that does not answer, nor 호환.
- read a section → 읽기: 읽기, 읽을 수 있습니다. Never 조회 for a section's read.
- write a section → 쓰기: 쓰기, 쓸 수 있습니다. Never 편집 for a section's write.
- health check → 헬스 체크; the one run before anything changes → 사전 헬스 체크. Never 생존 확인.
- rollback → 롤백. Never 되돌림.
- template → 템플릿; coverage → 커버리지; cap → 상한; cooldown → 쿨다운. Never 틀, 덮음, 천장, 휴식.
- output tokens → 출력; context window → 컨텍스트. Never 답, 창.
- a model's reasoning effort → 강도; an answer's token ceiling → 답변 상한. Never 노력, 답 천장.
- the rest of a list a line leaves unshown → 외 {n}: `Claude Code 외 2`; people → 외 {n}명, which a row of faces'
  count of the rest is heard as. Never 그 밖에, +{n}.
- brain (what a run read from the agent's memory store) → 브레인. Never 기억 저장소, 두뇌, 읽은 문서.
- a brain's type, shown and searched → the name the reader's language gives it (사실, 전해 들은 말, 세계관, 지식),
  with the brain's own word (fact, rumor, lore, knowledge) under it where a list shows both; the search takes
  either, and the match is marked on the name. Never show a type by its brain word alone.
- a memory that may not be overwritten (the brain's `fixed`) → 덮어쓰기 금지, its mark and the act that sets it; lifting
  it → 덮어쓰기 허용: 덮어쓰기가 금지된 기억. Never 고정, which is an org memory's `locked`, nor 잠금.
- a room's due memories (its promise, follow-up and check memories whose time or event has come) → 이 방에서 지금
  할 약속. Never 때가 된 기억, 만기된 기억, 예정된 메모리.
- an item's request in its own words → 요청 원문; the talk with the chat agent about an item, and the talk with a job over
  the question it asked → 의논. Never 대화 for the talk itself, which is a room's conversation. The one action that
  opens the talk over a job's question is named 이 주제로 대화하기, by the owner's word, and nothing else is.
- a part of a screen floating over it that the reader moves and sizes → 창: 창 이동, 창 크기 조절. Folding it to its pill is
  닫기 and unfolding it 열기, as a panel's; a sheet's two heights are set by 확장 and 축소. Never 윈도우, 팝업.
- a row of cards paged sideways → 이전, 다음, and the link that opens the row whole → 모두 보기. The next video offered
  near a video's end → 지금 재생, and its count to playing on its own → {n}초 후 재생.
- the card under a message showing the page a link leads to → 링크 미리보기: 링크 미리보기 불러오는 중…. Never 링크 카드,
  오픈그래프, OG.
- collapse, expand a panel → 닫기, 열기; collapse, expand in place → 축소, 확장. Never 접기, 펴기, 펼치기.
- the way back to the screen the reader came from → 뒤로. Never 돌아가기, 이전 화면.
- a page the console cannot show → its case as the title: 페이지를 찾을 수 없습니다, 권한이 없습니다, 연결할 수 없습니다,
  오류가 발생했습니다, each with one line saying what happened; the way to the console's start → 홈으로, and loading
  the page again → 다시 시도. Never 404 페이지, 에러, 접근 거부, 오프라인, and never the server's own message.
- reach a limit → 도달; a match → 일치, 해당; tied to → 연결된. Never 걸리다, 걸린 곳.
- reach a service → 연결되다: 봇에 연결되지 않아. Never 닿다.
- request → 요청하다. Never 청하다.
- choose, pick → 선택: 선택해 주세요, 선택 취소, {n}명 선택. Never 고르기, 골라 주세요, 물리기.
- a list several are chosen from → 선택 {n} / 전체 {m} and 선택한 것만, a chosen value the list no longer offers →
  목록에 없음; a dialog's tab holding what a save was refused for → 저장하지 못한 항목 있음.
- enter text → 입력: 입력해 주세요, {n}자 이내로 입력. Never 적어 주세요.
- launch, start a run → 실행. Never 띄우다, 뜨다, 발사.
- a tool call's clock in an agent's log → `실행 중 {time}` while it runs, `{n}분 넘게 실행 중` past the long mark; its
  supervisor's moments → 감독관 확인 요청 (with ` · 출력 없이 {time}`), 감독관 유지 (with ` · {time}까지`), 감독관 확인
  실패; how it settled → 완료, 실패, 답변 종료와 함께 끝, or 중지 followed by what stopped it: 진행 없음, 응답 없음, 감독관, 작업
  중지; its process → 프로세스 {pid}; a command that is a loop's → 반복. Never 타임아웃, 컷, 킬, 확인 요청됨, 대기 중
  for a call, or 종료 for its end.
- the moments a job or a run started and ended → 시작, 끝, each before its time: `시작 {time}`, `끝 {time}`, as
  a run's log names them. Never 완료 for the end, which a stopped or failed job never reached, and never 종료.
- stop a run → 중지; pause and resume a timer → 정지, 재개; run out of time → 시간 초과. Never 멈추기,
  다시 흐르게, 때를 놓침.
- a run the agency's restart or the rest cut before it ended, which the room's next round carries on → 중단되었습니다,
  followed by 이어서 진행합니다. Never 실패 for it, which reads as broken, nor 완료, which it never reached.
- a thing a unit stopped before it was made, a voice briefing among them → 중지됨; asking for it again → 다시
  요청: 보이스브리핑 중지됨 · 다시 요청 가능. Never 재요청, 멈춤.
- a voice briefing or the trial voice that plays by itself once another tab's voice, or the one before it, ends → 재생 순서
  대기 중. Never 차례를 기다리는 중 or a bare 대기 중.
- leave the queue → 대기열에서 제외. Never 대기열에서 빠지다.
- why a supervisor's round sent nothing to a room → 사유: `사유: {reason}` on its own line under the line saying it did
  not answer, and 사유를 밝히지 않았습니다 where the round named none. Never 까닭, 이유 없음.
- the approval pairs in a TODO item's head → 요청, 추천 and 결재, the owner's approval of an item being 결재 (결재됨,
  and 결재 대기 for one awaiting it in its pair; its state alone reads 결재). 추천 stands only where the item carries one, its
  tooltip saying it is not a 결재. Never 승인란, 서명란, 결재 전.
- set a TODO item aside → 보류, taking the hold back → 보류 해제: 보류, 보류 해제, 보류 사유, 보류 항목. The act and the
  state mark are the same word, and a held item's menu shows 보류 해제 in place of 보류. 보류 is the owner's own
  hold alone, one an item waits in until he says so again; a wait that ends by itself or is left to a check stands in
  the 대기 as 후속 대기 or 확인 대기, never as 보류. Never 보류 풀기, 재개, 대기로 돌리기
  for the release; 재개 stays a stopped work order's own word. A hold always carries its reason: its box is 보류 사유,
  never 사유 (선택). The notices tab lists every item held, under 대기 중인 항목, each with its chip (보류, 후속 대기 or
  확인 대기), its reason and the moments its hold waits for under 대기 조건, as the agency's line words them: `#<번호> 완료 시`, `#<번호> 배포 시`, followed by
  `· 충족됨` once it came and `· 충족 불가` once that item was dropped or merged, and 지정된 조건 없음 where
  the hold names none.
- switch a TODO item's job notices off → 알림 끄기, back on → 알림 켜기: 알림 끄기, 알림 켜기, 알림 꺼짐, 알림 끄기
  사유. The state is shown with its reason as `알림 꺼짐 · {reason}` on a TODO row, and as `{since}부터 알림 꺼짐 · {reason}`
  in the opened item, as a hold's line reads. Never 알림 중지, 알림 해제, 음소거, 무음.
- a job's command in the testbed's queue, on its TODO row → 테스트 중 while it holds a seat, 테스트 대기 <n>번째 while it
  waits, each followed by ` · ` and the command as the testbed names it. Never 검사 중, 차례 대기, 줄 서는 중. It is the
  one place a row says 테스트 중: the state chip never does, a deployment's check and suite reading 배포 중.
- how a deployment ended → 배포 완료; 배포 실패 for every run something failed, its gate among them, followed by the
  stage and the step that failed it, `{step} 종료 코드 {code}` or `{step} 중지 · 출력 없음` for a step ended as hung;
  배포 실패 · 롤백 where the release before it was put back; 배포 거부됨 for a run refused before it began; 배포 중단됨
  for a run withdrawn before it ended. Never 배포 안 함, which reads as a choice not to deploy, nor 배포 취소.
- where a change stands on its way live, in the title bar and on a TODO row → 배포 대기 for a merged commit waiting
  for its repository's batch deployment, and for the deployment's hold on the queue; 배포 순서 대기 for a deployment
  started and waiting its place in the testbed's deployment line; 배포 중 for a deployment under way. Each names its
  repository after ` · ` where one is known: 배포 중 · bmo-drive, 배포 중 · bmo-web 외 1, 배포 순서 대기 · bmo-job
  외 4. The list of the deployments waiting in the line → 순서 대기; the list of the deployments under way beside
  the one shown → 함께 배포 중. Never 줄 서는 중, 대기열 or 배포 큐 for the line.
- the minutes between the agency's flushes, each putting every commit 배포 대기 live at once → 일괄 배포 주기, its
  group 배포, its figure followed by 분. Never 플러시, 배포 큐 비우기 or 큐 간격.
- the database the deploy, backup, restore and bench lines speak of → 데이터베이스. Never 아카이브.
- the spans and sizes of the agency's queue notices → group Job 알림, its rows 대기 항목 표시 수 (개, empty 제한 없음),
  대기 현황 유지 시간, 알림 재전송 간격, 알림 유예 시간, 대기 Job 재알림 간격, 대기 Job 소유자 알림, 시작 지연 알림 (each
  초), 배포 지연 알림 (분) and 배포 실패 로그 줄 수 (줄); a figure refused → 최솟값 이상의 정수로 입력해 주세요. Never 큐 알림,
  스탠딩, 리텔 or 저널 for them.
- the research unit's words → 리서치, 분류 (a category), 대기열 (its queue), 제외 (dismissing an item), 보류 (a hold on its
  runs), 해당 (a document marked for the owner's word), 브리핑 (a brief), 보안 권고 (an advisory). Never 카테고리, 큐, 기각.
- set by hand → 수동 지정. Never 손으로 정함.
- what the machine's background units wrote, the monitor's tab → 로그; one entry of it → 줄: 줄 없음, 찾은 줄 없음; the
  group a unit stands in → 분류: 전체, 서비스, 백업, 배포, 테스트, 정기 작업; a line's priority → 수준: 오류, 경고, 그 외; a
  value taken out of a line → 가려진 값. Never 카테고리, 레벨, 기록 for the tab, 마스킹.
- an item's own three texts → 오간 대화, 배경, 목표: the words the item was asked in, what stands around the work and
  what the work is to reach, in that order, each under its own name and never poured into one block. Never 지시 for
  any of the three, which is the work order's and the chat agent's word; nor 요구 사항 or 맥락 for 배경; nor 목적 for
  목표, which stays an order's own purpose. 오간 대화 is the item's words as they were said, and 대화 기록 stays the
  room's record road.
- the steps of an item's plan, read as the examinations cut them → 다발: 다발, 다음 검수 위치, 검수 예정 없음. A 다발 is
  the steps since the 다발 before it was examined and ends at the step the supervisor examines; 다음 검수 위치 marks
  the first step examined at or after the stage the work stands in. Never 묶음, 그룹 or 뭉치 for the bundle, and never
  검토 for 검수, which is the review's word already in this guide.
- the TODO modal's tab of an item's work steps, its questions and its review → 진행; the tab beside 의논 where the item is
  approved, thrown out, moved in the queue and assigned → 제어. Never 관리 for that tab, nor 상태 for the 진행 tab.
- the words each of an item's jobs was started on, on the 지시 tab → Job이 받은 지시, each job card naming the job, its
  agent and when it started; the English its worker was handed beside them → Job에 전달된 영어; an item whose jobs left
  nothing to read → 지시 없음. A review entry or a stage report whose body holds no letter and no figure — the dash a
  unit records in place of nothing — says 작성된 내용이 없습니다 (the stage's, 이 단계의 보고 내용이 없습니다),
  never the mark alone and never the list's 없음 for these places.
- the stages of one work, said to somebody who cannot see the rail → 전체 {n}단계: the count and nothing else, since
  no stage of the list is the work's current one. Never {n}개 단계, {n}단계 중, nor a sentence naming a stage in progress.
- a step of a work order the work has not come to → 시작 전, and its empty log place says 아직 시작 전 · 로그 없음; the
  state line of such a step keeps its own word 대기 beside 진행 중 and 완료. Never 아직 시작하지 않음 for that place.
- the kinds a job's plan runs its stages under, on the job's own stage lines → 조사, 구현 and 검증, each with the plan's
  own sentence for the stage beside it; a stage working one of the several parts the work was divided into carries its
  place among them as `1/2` after the kind, the two counts and nothing else, and a stage of a kind the console has no word
  for is named 기타 단계. Never 탐색 for the first or 테스트 for the last, which are the research's and the gate's words.
  A TODO row's state chip names the stage as the job's stage lines do: 구현 8/8 while it is worked, 검토 중 · 구현 8/8 in
  any other state. An investigation, a verification and an implementation that is the only part show the kind alone,
  never 구현 1/1.
- the whole of a job's log, pressed back from one stage's part of it → 전체 로그.
- how long each kind of stage took across jobs → 단계별 시간 통계, its button 시간 통계: each row's figures `{n}회`, `합계 {time}`
  and `평균 {time}`, a kind's own row 전체, and over them `Job {n}개 · {at} 이후`. Never 소요 현황, 총합 or 평균치.
- what the runs of an item's stages worked, beside each stage and over all of them → 실행 time, 토큰 and 툴, the tokens
  standing whole with their kinds apart under them: the stage line reads `토큰 {tokens} · 툴 {n}회` under its owner and
  model, under it the kinds' bar names 읽기, 쓰기, 캐시읽기 and 캐시쓰기 each beside its figure, a kind no run reported
  standing as its word and —, its tooltip `실행 {time} · 총 {tokens} · 툴 {n}회`, and the whole over every stage
  `전체 · {time} · 토큰 {tokens} · 툴 {n}회`, and under the whole, for the runs no stage shown holds,
  `어느 단계에도 들지 않은 실행 {n}번 · {time} · 토큰 {tokens} · 툴 {n}회`. 실행 counts only the runs that ran: the examination, the
  deployment and the waits between runs are none of it. A figure no run reported reads as —, and a stage not begun
  says nothing at all. Never 공수, 사용 시간 or 소모량 for the worked time, and never 호출 for the tool calls, which
  stays the mention's never-word.
- the wait for an agent before a job takes a stage up, read apart from the worked time → 에이전트 대기 {time}, beside
  실행 {time} on the stage, the job record's row and the item's time lines, and after the calls on the whole line;
  a wait of nothing says nothing. Never 자리 대기, 좌석 대기 or 줄 서는 시간.
- a job's review → 보고; its entries → 검수 시작, 보고, 질의, 답변, 반려, 바로잡기, 통과, 소유자 보고, 소유자 결정,
  수락; its checks → 약속 이행, 결정 근거. The note a review's move leaves in the job's log → badge 검토, its movers
  → 감독관, 소유자 and 검증자. Never 리젝, 거절, 컨펌, and never 수정 or 정정 for what the examiner wrote
  again in place of the worker's words, which is 바로잡기.
- a user's job title and contact details → 프로필: 직함, 유선 전화, 휴대전화, 이메일. Never 유선번호, 핸드폰, 메일, and never
  직책 for the free job title, which is 직함.
- the one line a person says of themselves on their profile → 프로필 메시지. Never 상태 메시지, 한 줄 소개, 자기소개.
- opening the console room two people talk in alone, the button on a person's page → 대화하기. Never 채팅하기, 메시지
  보내기 or 1:1 대화; 이 주제로 대화하기 stays the question's own action (above).
- a person's grade in the company's scale → 직위; what they are in charge of → 담당업무. Never 직급, 담당 업무, 업무.
- one of a company's roles, carried in a unit → 직책: 직책, 직책 없음, 지금 직책 유지; the company's list of them on its
  own tab → 직책·종류. Never 역할 for it, which stays the 조직장 or 구성원 place, nor 포지션.
- a unit's kind in its company's words → 종류, the list 조직 종류: 조직 종류 없음. Never 유형, 타입, 구분.
- the name a unit's letters are numbered by → 약칭. Never 약어, 단축명, 코드.
- the unit a unit's approvals go up through → 결재 상위 조직, its parent marked `(기본값)` among the choices; the chain itself → 결재선. Never
  보고 라인, 상신 조직.
- the approval screen and a decision made in writing → 결재; a document's line → 결재선; its steps → 기안, 검토, 협의, 승인,
  and the people beside it → 참조, 통보, the pair together 참조·통보. These are the owner's own words. Never 결재 라인, 리뷰,
  합의 for 협의, 결재 for the approve step, 공유 for 참조.
- the acts on an approval document → 상신 (submit), 승인, 반려 (reject, with its 반려 사유), 회수 (the drafter takes it back),
  재기안 (drafted again), 접수 (a member of the handling unit takes it); each in every inflection, 상신했습니다,
  반려하지 못했습니다. A document not yet submitted → 임시저장; one whose line runs → 진행 중; one approved → 완료; one waiting
  for its handling unit → 접수 대기, then 처리 중. 반려 is the same word a job review takes, each on its own screen. Never
  제출, 거절, 철회, 취소 for these.
- the boxes a person and a unit read documents in → 결재함: 결재 대기 (with its count, 결재 대기 {n}), 기안함, 처리함,
  참조함; a unit's 완료함, 수신함, 참조함; the side list they are chosen from → 결재함 목록, a person's own heading it as
  내 결재함 and each unit's under the unit's name. Never 받은편지함, 대기열.
- a company's kinds of document → 양식: 양식, 새 양식, 양식 없음; the default set → 품의서, 내부 결재, 사내공문, 업무 협조, 휴가
  신청, 변경 보고; how a form numbers its completed documents → 번호 방식, its values 번호 없음, 양식별, 조직 약칭별; the number a
  document is given → 문서 번호. Keeping the forms and rules is 편집, as a setting's is; a document's own words are 수정. Never
  템플릿, 서식, 채번.
- a company's job authority table and one row of it → 전결 규칙: 전결 규칙, 새 전결 규칙, 전결 규칙 편집, 일반 (a rule naming no
  matter); its matter → 사안; an amount band → 구간 ({n}구간 never, 구간 {n}), its bound → 상한 금액, the last 상한 없음. A drafter
  deciding alone → 전결 권한. Never 위임 규칙, 결재 규칙, 조건.
- the unit a two-phase request arrives at → 처리 조직; the units a letter goes to → 수신처; the unit a document is drafted in →
  기안 조직. Never 처리 부서, 수신 부서, 기안 부서: a unit is 조직.
- the platform's document service, its screen and what a removal counts of it → 아티팩트: 아티팩트, 아티팩트 사본. Never
  아카이브.
- a completed document filed in the artifact service → 아티팩트 등록. Never 보관, which is retiring a thing.
- the platform's file service, its screen and every sentence naming it → 드라이브, the same word on every screen:
  드라이브, 드라이브에서 열기, 드라이브에 저장. Never 파일함, 파일 저장소, 클라우드.
- a folder or file of the drive kept for quick reach in the Files tree → 북마크: 북마크, 북마크 해제, 위치로 이동.
  Never 즐겨찾기, 별표 or 고정.
- a sentence naming a service → the service's own word from this guide in a `{service}` slot, the sentence written
  once for every service: `{service} 서비스에서는 찾을 수 없습니다.`, with 노트, 드라이브, 캘린더, 아티팩트 or 극장 in the
  slot. A particle after the slot is the one that follows 서비스, so it holds for every name; never one sentence per
  service, and never the service's repository name.
- the kinds an artifact document is filed as, 리서치, 기록, 학습자료, 원문 and 페이지 → 카테고리: 카테고리, 모든 카테고리,
  each opening its list; a document's category label, the filer's own word for the work that made it → 분류: 분류, 모든 분류.
  Never 종류 for an artifact document's kind: the owner's own choice of the word. The artifact's front page → 최신 문서, 많이 본
  문서 with its span 최근 7일 and 최근 7일 동안 읽은 문서 없음 for none, the documents the reader read last → 최근 본 문서
  with 최근 7일 동안 본 문서 없음 for none, 카테고리 with 전체 first; a row's link to its whole
  list → 모두 보기.
- how long a step or a document took → 경과, the summary of them → 경과시간, with 건수, 중앙값 and 최소 ~ 최대. Never 소요 시간, 처리
  시간.
- a platform app that brings no screen, named in the store and on the apps tabs → its own name: the drawing app → 그림,
  the voice app → 음성, the web explorer → 웹 검색, the works app → 일정 관리 (as its screen is called). Never the
  service's English name, nor a translator's reading of it such as 칠하다.
- the attendance screen → 근태; its views → 근무계획, 휴가, 업무 기록, 조직 근무계획 (a head's view of a unit), 설정. Never
  출퇴근, 근무 관리.
- a person's month the reader may not read, opened at that person's address → 이 사람의 근태는 볼 수 없습니다, said on the
  message island while the reader's own month opens. Never 찾을 수 없습니다 or 권한이 없습니다 for it.
- a month's plan of one person → 근무계획: 작성 전, 작성 중, 제출됨, and its act 제출, since it has no approver; its changes →
  근무계획 이력. A day the plan does not cover yet → 미설정, a state of the day rather than an empty cell: 미설정, 미설정 {n}일,
  미설정인 날 in a sentence, and writing them all → 미설정 채우기. Never 상신 for a plan, 빈 날, 미입력, 누락일.
- the kind of a planned day → 업무구분: 근무, 시차출퇴근, 출장, 휴무, 대휴, 공휴일, 휴가; half a day of leave → 반차, 오전 반차, 오후
  반차, and a whole day → 종일. Never 근무유형, 근무형태, 반일 휴가.
- a working day's hours → 근무시간: 출근, 퇴근, 휴게 (휴게 {n} 시작, 휴게 {n} 끝, 휴게 없음); a unit's own → 조직 근무시간, one
  taken from above → 상위 조직 설정 사용. Never 근무 패턴, 패턴, 쉬는 시간.
- a week on the person's own hours → 탄력근무; planned extra hours → 연장근무, the most a month may plan → 연장근무 한도, 한도
  없음. Never 유연근무 for 탄력근무, 초과근무, 잔업, 시간외 근무.
- a leave request → 휴가 신청, 새 휴가 신청; it runs as an approval document, so its acts and states are 결재's: 상신, 회수,
  임시저장, 진행 중, 승인, 반려. Never 제출 or 취소 for leave.
- one entry of what a day's hours went to → 업무 기록, its fields 시작, 시간, 업무코드, 업무명; the company's catalogue of codes →
  업무코드, 새 업무코드, 업무코드 없음, a code no longer used → 보관, 보관됨, and back → 복원; the hours of a day by code → 업무코드별 시간. An entry the
  person's supervisor drafted → 초안, waiting ones → 확정할 초안 {n}건, keeping one → 확정. Never 작업 기록, 업무일지, 작업명, 승인 for
  확정.
- a post a person holds beside their home unit → 겸직: 겸직 추가, 겸직 편집, 겸직 해제, 겸직 없음, 대상자, 조직장 겸임. Never
  겸임 for the post itself, 파견, 소속 추가.
- acting for a unit's head for a period → 직무대행: 직무대행 지정, 대행자, 종료일, `{date}까지`, and the mark 대행. Never 대리,
  which is a rank, nor 권한 위임.
- what holds for a whole unit and every agent serving its people is given → 조직 기억: 기억 추가, 기억 편집, 기억 삭제,
  기억 없음, 이 조직의 기억, 상위 조직의 기억; its fields → 내용, 주제, 고정 (no unit below overrides its topic), 사내 한정
  (kept from a room where someone outside the company sits); a member's word waiting for a writer → 제안, answered 수락
  or 거절, 제안 없음; who may write it without heading the unit → 조직 기억 쓰기 권한, 권한 부여, 권한 해제. Never 메모리,
  공통 기억, 잠금 for 고정, 대외비 for 사내 한정, nor 승인 or 반려 for a proposal, which stay an approval's words.
- a memory of the organisation about one person, what it may know of them → its field and mark 인물; the person's own
  such memories on 계정 → 조직에 공유한 내 정보: 정보 추가, 정보 삭제, 공유한 정보 없음. Never 신상, 개인 정보 for it.
- what every agent may read, above every company → 전역 기억 in Korean text; on 조직 기억 with 전체 chosen, its
  candidates' review → 검토, each decided 전역 기억으로 등록, `{brain}에 유지` or 버리기; a tip kept by an agent → 요령, a check worth
  running each time → 점검, reference knowledge → 지식. Whether a unit's people have a layer read → 읽기 범위: 전역 기억
  읽기, 조직 기억 읽기. Never 전역 베이스, 공용 기억 or 글로벌 for the base.
- the record of changes to a person's place → 이력: 이력 없음. Never 히스토리, 로그, 발령 내역.
- the one screen of the organisation's works, its menu and its title → 일정 관리. 업무 is never a menu's or a screen's
  name.
- one piece of work in the works tree, and each card, row or bar that draws one on 일정 관리 → 업무: 업무, 새 업무, 내 업무,
  내 개인 업무, `{name} 업무` for a unit's, 업무가 아직 없습니다, one with no date → 날짜 없는 업무; the works under one →
  하위 업무 (하위 업무가 아직 없습니다), the one above → 상위 업무. A work's kind → 종류: 묶음 업무 (one rolled up from the
  works under it), 단발 업무, 누적 업무, 기한 조건 (a milestone, ending once its conditions hold), 끼어든 업무 (an
  interruption, counted `끼어든 업무 {n}건 · {m}분`). Its state → 상태: 초안, 진행, 완료, 취소됨; on a card only 초안 and
  취소됨 are shown, since the column says the rest. Never 작업, 항목, 하위 작업 for a work, nor 에픽, 스토리, 버그 for
  a kind.
- the left list of 일정 관리 → 조직 목록, its rows 내 업무, each company and each unit by its own name. A board's
  column → 열, each a status (상태), its role → 단계: 시작 전, 진행 중, 완료, its limit → 최대; a work's 우선순위
  (가장 높음, 높음, 보통, 낮음, 가장 낮음), 레이블, 포인트, 스프린트 and the 백로그 it waits in. Never 스토리 포인트, 컬럼, 칸, and 태그 for a label.
- who carries a work → 담당자; giving it to them → 할당: 할당, `{name} 할당`, 할당이 아직 없습니다; their acknowledgement →
  확인, the assignment standing 확인 대기 until it is given and 확인함 after; a unit's head the assignment went past →
  건너뛴 조직장.
- a work's share of its parent → 가중치; dividing one work into several → 나누기; its changes over time → 이력, each
  change named by what changed (범위, 가중치, 종류, 목표, 계획, 날짜, 담당자, 상위 업무, 상태, 나누기, 진척, 우선순위, 레이블, 포인트) and shown
  as `{before} → {after}`. Never 히스토리.
- how far a work has gone → 진척, its entries 진척 기록; where the plan says it should be → `계획 {percent}` beside it; its
  signal → 정상, 주의, 위험; risks in the works under it → 하위 위험 {n}건. Its due date → 기한, `{n}일 남음` while it is
  still to come, 오늘 마감 on the day, 기한 지남 once past; its start → 시작일. Never 순조 for 정상, 진행률 for 진척,
  마감일 or 데드라인 for a due date.
- an entry the person's supervisor drafted → 초안, keeping it → 확정, letting it go → 철회; the drafts on a work another reads →
  `확정 전 초안 {n}건`; one drafted from what an agent did → AI 작업. What an entry rests on → 증거, counted `증거 {n}건`;
  one resting on the person's word alone → 진술. Never 미확인, 승인 for 확정, 취소 or 삭제 for 철회, 근거 for 증거.
- the ways the chosen place's works are read on 일정 관리 → 보기: 요약, 타임라인, 백로그, 보드, 캘린더, 목록, and for a
  head 오늘, 주간 보고, 월간 보고. 일정 is never a view's name: it is a calendar event alone. The works at risk
  gathered at the list's head → 위험 업무; a scope that changed this week → 범위 변경; the signal's column → 전망. A
  person's day: a line their supervisor wrote → 감독관 작성; a line left unmoved day after day → `{n}일째 진척 없음`; nothing
  written → 기록 없음; nothing written on a day whose end-of-day question found the person's supervisor not connected →
  감독관 연결 안 됨, never 연결 실패 or 감독관 오프라인; a day off in its place in the attendance screen's words (휴가, 오전 반차, 오후 반차, 출장, 휴무,
  대휴, 공휴일). The weekly report's parts → 중점 업무, 진척 변화, 밀린 업무, 다음 주 기한 조건, 사람별 요약, 가치 분류 (분류
  없음 for works with none), 조직장 의견; its columns 시작 진척, 종료 진척, 최근 진척; its weeks → 이전 주, 다음 주; the
  sheet → 다운로드. A reader's remark on a work, or a head's on a person → 의견: 의견, 의견 추가, 등록, 의견이 아직
  없습니다, a head's marked 조직장. Never 진척 나무, 변화 없음 for a line left unmoved, 댓글, 코멘트, 내려받기.
- the weekly and monthly reports, in the words of the company's productivity workbooks so a reader of the workbook reads
  the same words: a work's classification → 분류 코드, its Level1 → 가치 분류, an entry's kind of work → 활동, the site or
  project it is for → 구분지표; the hours → 계획시간, 실적시간, 계획 대비, 정규, 야근, 휴무, 휴일 근무, KPI 시간, KPI 비율,
  야근 비율, 야근 편차, 1인당 시간, 인원; the spans → 전월 누계, 당월, 연간 누계; a person's own work in a head's report →
  개인 업무. Next week's plan → 계획, its draft → 계획 초안, keeping it → 확정; a head's coaching on a plan line →
  코칭, its kind → 코칭 분류, the line it takes from the company's list → 피드백. The weekly report's tables → 계획 대비 실적, 분류별 시간, 야근 업무, 업무별 시간, 구분지표별 시간, its week
  `{month}월 {number}주차`, the 40-hour check → 40시간 계획 and 40시간 실적, each 완료 or 미달, a class over or under
  its plan → 130% 초과, 70% 미만 in the 판정 column, the row a table is drawn for → 대상; the monthly report's →
  월간 코칭, 월별 추이, KPI 집계, 통계, 조직장 의견 (현황, 대책, 해석, 개선활동 with 당초, 변경, 효과); a level of the
  classification below Level1 → `{n}단계`; the row heading of a table → 구분, its total → 합계. Exporting the
  workbook's input rows → 실적 내보내기. Never 레벨, 공수, 오버타임, F/B, 실적 시간 with a space.
- a milestone's conditions → 조건: 조건 충족, 조건 미충족, 완료 조건; an approver's rejection of them → 반려, with its 반려
  사유, as an approval document's; the approval forms it waits on → 결재 양식; who approves → 승인자. Never 거절 for it.
- one work handing something to another, or to a unit → 관계, its kinds 인계, 검수, 참조, 보고, 변경 요청, 업무 요청, sent
  as 보냄 and arrived as 받음; answered 인수, 반려, 통과, 조건부 통과, 완료 or 거절; how long it waited → 대기 {span}
  while it waits, 응답 경과 {span} once answered. A relation or minutes not yet sent or confirmed → 초안; minutes
  confirmed → 확정.
- the TODO items that carry a work, and the work's tab listing them → TODO, each item `#{number}` and its title;
  filing a new one for the work → 항목 만들기; linking one that stands by its number → 연결, its field 항목 번호;
  ending a link → 연결 해제, ended 연결 해제됨, with its 사유; its state as the TODO panel names it (결재, 대기,
  진행 중, 보류, 완료, 병합됨), and dropped → 취소됨; how it came to carry the work → 여기서 만듦, 연결함, 병합으로 옮김,
  파생 항목; a work no item carries any more → 실행 항목 없음, one whose item is held → 항목 보류; keeping the work open
  past its items → 항목 완료 후에도 진행; an entry an item wrote → TODO 작성, `TODO #{item} 작성`. Never 캐리어, 운반,
  수행 항목, 버려짐.
- an item's job branches with their checkouts and dev servers → 작업 공간; landing a branch on main from it → 병합,
  landed → 병합됨; taking its checkouts and dev servers down → 정리; the diff → 변경 내용, shown by 변경 내용 보기; a
  change not yet committed → 커밋 전; a checkout's development server → 개발 서버, stopped → 꺼짐; another item at work
  changing the same files → 파일 충돌. Never 워크스페이스, 머지, 클린업, 파일 겹침.
- a meeting's record → 회의록, the action items it lists → 임무. A template a new work opens on → 템플릿, each standing
  by its own name in the pack (단기 업무, 단계·게이트 …).
- what a record belongs to, a unit, and the company a person belongs to → 소속: 소속, 소속 조직 구성원, 소속 회사가
  없습니다; a record that belongs to none shows 없음. Never 소속
  없음, and never 담당 or 담당자 for it, which is who keeps or approves a thing.
- the customers' voice box, where a person sends the platform's maker a word and the maker answers, its entry and its
  screen → 고객의 소리, as the administrator who answers reads it among the 시스템 서비스; the same entry in a member's own
  menu, where they send the maker a word → 문의. Never 피드백, VOC, 의견함, and never 고객의 소리 in a member's menu.
- one word a person sends there → 의견: 의견 보내기, 새 의견 보내기, 의견을 보냈습니다, 의견을 보내지 못했습니다; its
  kinds → 버그, a fault the sender met, and 건의, something the sender wants changed or added. Never 버그 리포트 or
  제안 on this screen. 의견 on 일정 관리 stays a reader's remark on a work, each on its own screen.
- its states → 접수, as it arrives, 검토 중, 완료 and 반려. 반려 is the same word an approval document and a job review
  take, and 접수 here is a word's arrival, not a handling unit taking an approval document; each on its own screen.
- the maker's word on a sent 의견 → 답변: 답변, 답변했습니다, 답변하지 못했습니다; the sender's word back on the same
  의견 → 추가 의견: 추가 의견 보내기, 추가 의견을 보냈습니다, 추가 의견을 보내지 못했습니다. Never 답글, 댓글 or 회신
  for either.
- the set of nodes a research's mind map starts from → 프리셋: 프리셋, 프리셋 없음; the map itself → 마인드맵. One
  item of it → 노드, a line between two → 링크 and what it says of them → 관계; the thing researched, in the middle →
  조사 대상; a node taken only where a research names it → 선택 노드. Never 가지, 연결선 or 주제 for these. 노드 here
  and a machine's 노드 each stand on their own screen.
- a job's pipeline, drawn as a graph → 파이프라인; its parts → 노드, and a line between two → 연결선, a pipeline's own
  word, since 링크 is a mind map's; where a wire leaves a node → 출력, where it enters → 입력; the condition a wire is
  taken on → 항상, 통과 and 실패, and on a supervisor's review 통과 and 되돌리기; the most times a failing wire is taken →
  최대 횟수; a pipeline's earlier saves → 버전; the pipeline a job runs where its item names none → 기본, 기본으로 지정;
  making another from one → 복제. A node's kinds are 에이전트, 지시, 툴 호출, 감독관 검토, 검사 and 합류. Never 엣지,
  간선 or 와이어 for a wire, and 잡 is Job here as everywhere.
- a check run when a job's coder says the work is done, on the pipeline screen's own tab → 확인, the words handed back
  where one fails → 반려 문구, how often it runs → Job당 한 번, 저장소마다. It is not the pipeline's 검사 node.
- a definition saved to a file for another person → 내보내기, and one made from such a file → 가져오기: 내보내기,
  파이프라인 가져오기, 프리셋 가져오기, 가져오지 못했습니다. Never 익스포트, 임포트, 다운로드, 업로드 or
  불러오기 for them; 내보내기 of a member from a room stays its own, each on its own screen.
- **One screen speaks in one style.** A notice, a guidance line and an error end in 합니다 and
  했습니다 throughout; 어요 is never mixed into them.
- **No dash between words.** A range is written `{min}~{max}`; a caveat on a title stands on its
  own smaller line, or after a ` · `.
- a room shared with other BMO servers → 공유 방: 공유 방 만들기, its 초대 코드: 초대 코드로 참여, 참여. Never 연합 방, 페더레이션; this 초대 is a shared room's alone.
- who holds a shared room → 방 주인 (handed on as 주인 넘기기, taken up as 넘겨받기), those the owner names → 방 관리자
  (관리자 지정, 관리자 해제; never 관리자 alone, which is the platform's administrator), the owner's replacement → 주인 승계,
  by 투표 or 참여한 순서. Its people are 대화상대, as any room's.

## The other languages

- Each line is `<the Korean UI word> → <English> / <Japanese> / <Simplified Chinese>`. Wherever the Korean writes a
  concept by its word, each translation writes it by the word named here; where the Korean word stands for
  something else — 공급자 is a provider, 서비스 워커 the browser's service worker, 항목 a form's field — the
  translation writes that thing by its own word.
- 감독관 → supervisor / スーパーバイザー / 主管.
- 실시간 대화 → live talk / リアルタイム会話 / 实时对话.
- 프리셋 → preset / プリセット / 预设; 마인드맵 → mind map / マインドマップ / 思维导图.
- 노드 → node / ノード / 节点; 링크 → link / リンク / 链接.
- 파이프라인 → pipeline / パイプライン / 流水线; 연결선 → wire / 接続線 / 连线; 합류 → join / 合流 / 汇合.
- 확인 (a job's), 반려 문구 → check, return message / チェック, 差し戻し文言 / 检查, 退回文字.
- 공용 → shared / 共用 / 公用.
- 내보내기, 가져오기 (a file) → Export, Import / エクスポート, インポート / 导出, 导入.
- 플랫폼 → platform / プラットフォーム / 平台.
- 계정 서비스 → account service / アカウントサービス / 账号服务.
- 에이전트 → agent / エージェント / 智能体.
- 브레인 → Brain / ブレイン / Brain.
- 미결 → open issues / 未決事項 / 待决事项.
- 보류 → on hold / 保留 / 暂缓.
- 결재 (an item awaiting the owner's approval) → Approval / 承認 / 审批; 대기 (the items that start by themselves) →
  Pending / 待機 / 等待; 후속 대기 → Waiting for a predecessor / 後続待ち / 等待前序.
- 확인 (a check left to the reader) → To check / 確認 / 待确认; 확인 완료 → Checked / 確認済み / 已确认.
- 중요 → important / 重要 / 重要.
- 노드용 토큰 → node token / ノード用トークン / 节点令牌.
- 드래프트 → draft / 下書き / 草稿.
- 그림, 음성, 웹 검색, 일정 관리 (platform apps) → Paint, Voice, Web search, Scheduling / ペイント, 音声, ウェブ検索,
  スケジュール管理 / 画图, 语音, 网页搜索, 日程管理.
- 공급 → supply / 供給 / 供给; 공급자 → provider / プロバイダー / 提供商.
- 로그인 (a sign-in of one's own at a provider) → login / ログイン / 登录; one of them numbered within its own account →
  `Claude account {number}` / `Claude アカウント {number}` / `Claude 账号 {number}`; beside the provider's name
  `Account {number}` / `アカウント {number}` / `账号 {number}`.
- 구독 로그인 → Subscription login / サブスクリプションログイン / 订阅登录; API 키 → API key / APIキー / API 密钥.
- 로그인 기록 → Sign-in history / ログイン履歴 / 登录记录.
- 인증 → Authentication / 認証 / 身份验证; 자격 증명 → Credentials / 認証情報 / 凭据; 로그인·키 → Logins and
  keys / ログイン・キー / 登录与密钥.
- 빌려주기, 빌려줌 (a platform Claude account) → lend, lent / 貸し出し, 貸出中 / 出借, 已出借.
- 비밀 보관함 → Secret Vault / シークレット保管庫 / 密钥保管库.
- 저장소 → repository / リポジトリ / 仓库.
- 파일 충돌 → File conflict / ファイル競合 / 文件冲突.
- 워커 → worker / ワーカー / 工作器.
- 빈 작업 폴더 → empty work folder / 空の作業フォルダー / 空的工作文件夹.
- 지정된 체크아웃 → the named checkout / 指定したチェックアウト / 指定的检出.
- 판정 → verdict / 判定 / 判定.
- 방 → room / ルーム / 房间.
- 아바타 모드 → Avatar mode / アバターモード / 分身模式.
- 대화 기록 (the record road) → Room record / 会話記録 / 对话记录.
- 항목 → item / 項目 / 条目.
- 사용량 항목 → usage item / 使用量項目 / 用量条目.
- 오간 대화 (an item's own words) → Conversation / やり取りした会話 / 往来对话; 배경 → Background / 背景 / 背景;
  목표 → Goal / ゴール / 目标.
- 다발 (of an item's plan steps) → bundle / バンドル / 批; 검수 → review / 検収 / 验收, the word the packs already
  give it; 다음 검수 위치 → Next review / 次の検収位置 / 下一验收位置; 검수 예정 없음 → No review scheduled /
  検収予定なし / 暂无验收安排.
- 조직장 → head / 組織長 / 负责人.
- 영구 삭제 → delete permanently / 完全に削除 / 永久删除.
- 위임 사슬 → delegation chain / 委任チェーン / 委托链.
- 아티팩트 → artifact / アーティファクト / 制品.
- 인물 (the person an org memory is about) → person / 人物 / 人员.
- 전역 기억 → platform memory / 全体の記憶 / 全局记忆.
- 고객의 소리 → Customer voice / お客様の声 / 客户之声; 문의 → Contact / お問い合わせ / 联系我们; 출처 → Source / 提供元 / 来源.
- 마켓플레이스 → Marketplace / マーケットプレイス / 插件市场; 플러그인 → plugin / プラグイン / 插件; 회수 → recall / 回収 / 收回; 복제 → clone / 複製 / 复制.
- 스킬 → skill / スキル / 技能; 스킬 적용 → attach / 付ける / 附加.
- the settings block holding an agent's messages, voice messages and briefings each to a language → 출력 언어; its
  three fields → 텍스트 메시지, 음성 메시지, 보이스브리핑; none chosen → 상대방 언어에 맞춤. Never 응답 언어, 강제 언어.
- the chip that plays one message's voice beside its time → its names 음성 메시지 재생, 음성 메시지 정지.
- a talk held aloud with an agent, each side answering as the other stops → 실시간 대화: 실시간 대화, 실시간 대화 설정; its switch → 실시간 대화 사용; the model that answers it first → 답하는 모델, none of its own → 따로 두지 않음 (never 사용 안 함, which reads as the talk turned off), listed as 공급자 모델 and 로컬 모델. Never 음성 채팅, 통화, 라이브 토크.
- the words the transcriber mishears kept with what was said, and its settings section → 받아쓰기 교정 (Hearing
  corrections / 文字起こしの補正 / 转写纠正); one row → 교정: 교정 추가, 교정 삭제, 교정 없음; its two sides → 잘못 들은
  말, 실제 말. Never 보정, 오인식, 치환.
- the settings section holding a browser's audio and the saved voices → 음성 (Audio / 音声 / 音频), the word the voice app
  and the room's voice-note tab also go by; 목소리 stays for a person's own voice, a saved one (저장한 목소리) and a talk's voice.
- the microphone chosen → 입력 장치, the speaker → 출력 장치 (Input device, Output device / 入力デバイス, 出力デバイス / 输入设备, 输出设备),
  one with no name 마이크 {n} or 스피커 {n}, the browser's own choice 기본값, a kept one the browser does not list 저장한 장치; how quiet a voice may be and still begin a turn →
  입력 감도 (Input sensitivity / 入力感度 / 输入灵敏度). Never 마이크 감도, 음량.
- the live talk's loud-speaker switch, the answer sounded from the phone's speaker as on a speakerphone → 스피커 모드 (Speaker mode / スピーカーモード / 扬声器模式); the output device stays 출력 장치 and never takes this word.
- the press on a live talk's notice that it could not listen, opening it anew → 다시 열기 (Open again / もう一度開く / 重新打开).
- the full-window live talk and the bar it shrinks to → 작게 보기 and 크게 보기; the list of the talk's lines in it → 대화 내용. Never 최소화, 최대화, 자막.
- what a live talk is doing → 듣는 중, 생각하는 중, 말하는 중, and before it hears, 마이크 여는 중; the parts of what a turn took → 침묵, 판단 (of the turn's end), 듣기, 첫 문장, 목소리, 재생, 합계, each with its seconds.
- a talk's voice still being told apart → 분석 중 (Analysing / 分析中 / 分析中); a sound heard that is no speech → `소리: {name}` (Sound / 音 / 声响), each name a noun for what sounds, without 소리.
- a short word said while the other speaks, which takes no turn → 맞장구.
- what makes the sound of an agent's words → 음성 엔진 (voice engine / 音声エンジン / 语音引擎); a registered one is a 목소리 서비스.
- a registered service that hears or says a live talk → 듣기 서비스, 목소리 서비스 (listening, voice / 聞き取り, 音声 / 听写, 语音).
- the supply page's section of those services → 듣기·목소리; one with none chosen → 기본값 사용, a chosen one since deleted → 삭제된 등록; trying one before saving → 시험.
- the live talk's two waits → 말 끝 대기 (end of speech) and 덜 끝난 말 대기 (unfinished speech), in 초.
- `{n}명 읽음` (a sent message's mark) → Read by {n} / {n}人が既読 / {n} 人已读.
