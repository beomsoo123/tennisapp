/**
 * 아직 준비 중인 기능 스위치. 화면(브라우저)과 서버가 같이 읽는다.
 *
 * passwordResetMail: 비밀번호 찾기(재설정 메일). 메일 서비스가 아직 연결되지 않아 꺼 둔다.
 *   켜는 방법: lib/mailer.ts의 sendMail을 실제 메일 서비스(Resend 등)로 바꾸고, 키를 배포 환경 변수에 넣은 뒤 true로 바꾼다.
 */
export const FEATURES = {
  passwordResetMail: false,
} as const;

export const PASSWORD_RESET_NOT_READY =
  "비밀번호 찾기는 아직 준비 중이에요. 비밀번호를 잊었다면 다니는 아카데미에 문의해 주세요.";
