// The generated report is standalone. It uses the same cohort function as
// the command-line tool and never sends observer reports to a server.
export function studyReport(){
  const target=document.getElementById('study-rows');
  const status=document.getElementById('study-count');
  const picker=document.getElementById('study-files');
  const names={
    unassisted:'Understood unaided',surprised:'Reacted to the reveal',
    secondRide:'Started Rock Hop',allFive:'Cleared all five',replay:'Replayed',
    rankAttempt:'Tried to improve rank',shared:'Shared the ride',recommend:'Would recommend'
  };
  function render(rows){
    const results=cohort(rows);
    status.textContent=rows.length+' of 20 first sessions loaded'+(rows.length<20?' · '+(20-rows.length)+' more needed':'');
    target.replaceChildren();
    for(const [key,name] of Object.entries(names)){
      const r=results[key],line=document.createElement('tr');
      const observed=r.sample?r.hits+' / '+r.sample+' ('+Math.round(r.value*10)/10+'%)':'—';
      const needed=Math.ceil(r.target*20/100);
      const verdict=r.pass===null?r.missing?r.missing+' missing':'Pending':r.pass?'Met':'Below target';
      for(const field of [name,observed,needed+' / 20',verdict]){
        const cell=document.createElement('td');
        cell.textContent=field;line.appendChild(cell)
      }
      if(r.pass!==null)line.lastElementChild.className=r.pass?'good':'slower';
      target.appendChild(line)
    }
  }
  render([]);
  picker.onchange=async()=>{
    const files=Array.from(picker.files);
    picker.disabled=true;
    try{
      const inputs=new Set(),rows=[];
      for(const file of files){
        const row=JSON.parse(await file.text());
        if(row?.source!=='study'||row.automated||row.rendering==='simulated'||!Array.isArray(row.started)||!Array.isArray(row.cleared)){
          throw Error('Choose only reports from first-time player sessions.')
        }
        const text=JSON.stringify(row);
        if(inputs.has(text))throw Error('Two reports are identical. Select one report per participant.');
        inputs.add(text);rows.push(row)
      }
      render(rows)
    }catch(error){
      render([]);
      status.textContent=error instanceof SyntaxError?'One file is not valid JSON. Check your selection.':error.message
    }finally{picker.disabled=false;picker.value=''}
  }
}
