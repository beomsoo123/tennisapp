/** 다크 모드 설정값. 서버 레이아웃과 브라우저 토글이 함께 쓰므로 "use client" 파일 밖에 둔다. */
export const THEME_KEY = "theme";

/** 그리기 전에 <html data-theme>을 넣는 인라인 스크립트. 고른 값이 없으면 기기 설정을 따른다. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
