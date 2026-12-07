# 💬 톡 리포트

카카오톡 대화 내보내기 파일을 분석하는 사이트입니다.

## 배포 (Netlify)

1. Netlify에서 **Add new site → Import an existing project → GitHub**로 이 저장소를 연결하고, 아래처럼 설정하세요.
   - **Branch to deploy**: 이 폴더가 있는 브랜치
   - **Base directory**: `talk-report`
   - Build command, Publish directory는 비워 두세요. `netlify.toml`이 알아서 정해요.
   (폴더를 끌어다 놓는 방식은 통계만 되고 AI 리포트 서버 함수는 동작하지 않아요.)
2. Netlify **Site configuration → Environment variables**에 `ANTHROPIC_API_KEY`를 추가하세요.
3. 다시 배포하면 끝. 사이트 주소 첫 화면이 바로 톡 리포트예요.

## 주의
- AI 리포트 1회에 API 요청 7번이 나가요. 긴 대화면 대략 1~2달러예요. Anthropic Console에서 사용 한도를 꼭 걸어 두세요.
- AI 리포트는 동의를 받은 뒤에만 최근 대화(최대 15만 자)를 Anthropic API로 보내요. 이 사이트는 저장하지 않아요.
