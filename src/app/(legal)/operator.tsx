import { LEGAL } from "@/lib/brand";

/** 운영자·연락처 줄. 아직 채우지 않았으면 준비 중으로 보인다 (lib/brand.ts LEGAL). */
export function OperatorInfo() {
  return (
    <ul>
      <li>운영자: {LEGAL.operatorName || "운영자 정보 준비 중"}</li>
      <li>문의: {LEGAL.contactEmail || "연락처 준비 중"}</li>
      {LEGAL.privacyOfficer && <li>개인정보 보호책임자: {LEGAL.privacyOfficer}</li>}
    </ul>
  );
}
