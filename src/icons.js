const icons={
 new:'M2 22l1-5L17 3q2-2 4 0t0 4L7 21zM15 5l4 4M2 4h7M5.5 1v6',
 track:'M3 25C8 3 35 28 41 4M8 27C15 9 38 32 45 8',
 lift:'M3 25 42 5v21M3 28 42 8M18 19v7m9-12v12m8-16v16',
 bank:'M5 23C2 4 25-2 42 13L32 25C22 14 12 21 5 23ZM5 23C5 9 25 4 37 19M11 20l-1-8m12 6 3-12',
 loop:'M2 26h21C43 26 37 3 24 3S5 26 24 26h21M24 23C39 23 34 6 24 6S9 23 24 23Z',
 brake:'M8 9h36l-6 10H2zM9 19l-4 7m16-7-4 7m16-7-4 7M7 13h33',
 more:'M13 8h30M3 8h3m14 7h23M3 15h10m20 7h10M3 22h23M9 5v6m8 1v6m12 1v6',
 board:'M6 4h12v5c0 10-12 10-12 0zM6 6H2q0 7 6 7m10-7h4q0 7-6 7m-4 4v4m-5 0h10',
 undo:'M9 5 3 11l6 6M4 11h10q7 0 7 8',
 redo:'m15 5 6 6-6 6m5-6H10q-7 0-7 8',
 fit:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M9 12h6m-3-3v6',
 inspect:'M3 4v16h18M5 15l4-6 4 5 7-9',
 share:'M12 16V3m-5 5 5-5 5 5M4 11v9h16v-9',
 pause:'M8 5v14m8-14v14',play:'M6 4 19 12 6 20z',
 audio:'M3 9h4l5-4v14l-5-4H3zm13-1q4 4 0 8m3-11q6 7 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
 hideHUD:'M2 12Q12-2 22 12 12 26 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 3l18 18'
};
export const icon=(name,wide=false)=>'<svg width="21" height="21" viewBox="0 0 '+(wide?'48 30':'24 24')+'" fill="none" stroke="currentColor" stroke-width="'+(name==='pause'?4:2)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
