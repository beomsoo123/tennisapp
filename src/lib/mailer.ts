export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * 메일 발송 지점. 아직 메일 서비스(SES, Resend 등)를 연결하지 않았으므로
 * 서버 콘솔에 내용을 출력한다. 운영 전에 이 함수만 실제 발송으로 바꾸면 된다.
 */
export async function sendMail(mail: Mail): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[mail] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
}
