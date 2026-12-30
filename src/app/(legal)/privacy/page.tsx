import type { Metadata } from "next";
import { APP_NAME, LEGAL } from "@/lib/brand";
import { OperatorInfo } from "../operator";

export const metadata: Metadata = { title: `개인정보 처리방침 · ${APP_NAME}` };

export default function PrivacyPage() {
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1>개인정보 처리방침</h1>
        <p className="text-sm text-zinc-500">시행일: {LEGAL.effectiveDate}</p>
      </header>
      <section>
        <h2>1. 수집하는 정보</h2>
        <ul>
          <li>가입할 때: 이름, 생년월일, 휴대폰 번호, 이메일, 비밀번호(암호화해 저장), 만 19세 미만인 경우 보호자 연락처</li>
          <li>아카데미가 등록하는 정보: 수강권·결제 기록(금액·수단), 레슨 예약·출석 기록, 실력·목표 메모, 신분 확인 사진(아카데미가 올리는 경우)</li>
          <li>이용하면서 생기는 정보: 취소·변경 신청 사유, 알림 기록, 알림을 받는 기기의 푸시 주소, 접속 기록</li>
        </ul>
      </section>
      <section>
        <h2>2. 이용 목적</h2>
        <ul>
          <li>회원 확인과 아카데미 연결, 수강권·레슨 관리</li>
          <li>레슨 알림과 예약 변경 안내</li>
          <li>부정 이용 방지와 서비스 개선</li>
        </ul>
      </section>
      <section>
        <h2>3. 보관 기간</h2>
        <ul>
          <li>회원 탈퇴 시 로그인 계정(이메일·비밀번호·가입 정보)과 알림 기록을 지체 없이 지웁니다.</li>
          <li>아카데미가 관리하는 회원 카드와 수강·예약 기록은 아카데미에 남으며, 아카데미가 회원을 삭제하면 신분 확인 사진과 함께 지웁니다. 삭제를 원하면 아카데미에 요청할 수 있습니다.</li>
          <li>앱 안 알림은 90일이 지나면 자동으로 지웁니다.</li>
          <li>법령에 따라 보관해야 하는 정보는 그 기간 동안 따로 보관합니다.</li>
        </ul>
      </section>
      <section>
        <h2>4. 다른 곳에 제공</h2>
        <p>회원이 연결 코드를 넣어 연결한 아카데미에 이름·연락처·생년월일(보호자 연락처 포함)과 수강 기록을 제공합니다. 그 밖에는 회원의 동의나 법령에 근거가 있을 때만 제공합니다.</p>
      </section>
      <section>
        <h2>5. 처리를 맡기는 곳</h2>
        <ul>
          <li>Vercel Inc.: 서비스 서버 운영(호스팅)</li>
          <li>MongoDB Inc.(MongoDB Atlas): 데이터베이스 보관</li>
          <li>브라우저 푸시 서비스(Google, Apple, Mozilla 등): 앱 푸시 전달. 알림 내용은 암호화되어 전달됩니다.</li>
        </ul>
        <p>위 업체의 서버가 국외에 있을 수 있으며, 이 경우 서비스 제공에 필요한 범위에서 정보가 국외로 옮겨져 보관될 수 있습니다.</p>
      </section>
      <section>
        <h2>6. 이용자의 권리</h2>
        <p>언제든 자기 정보를 보거나 고칠 수 있고, 삭제·처리 정지를 요청할 수 있습니다. 알림은 앱의 알림 설정에서 끌 수 있습니다. 만 14세 미만 아동은 법정대리인의 동의를 받아야 가입할 수 있습니다.</p>
      </section>
      <section>
        <h2>7. 안전하게 지키는 방법</h2>
        <ul>
          <li>비밀번호는 되돌릴 수 없는 방식으로 암호화해 저장합니다.</li>
          <li>모든 통신은 암호화(HTTPS)하고, 아카데미는 자기 회원 정보만 볼 수 있습니다.</li>
          <li>신분 확인 사진은 공개 주소 없이 보관하고, 로그인한 그 아카데미만 볼 수 있습니다.</li>
        </ul>
      </section>
      <section>
        <h2>8. 문의와 개인정보 보호책임자</h2>
        <OperatorInfo />
      </section>
    </>
  );
}
