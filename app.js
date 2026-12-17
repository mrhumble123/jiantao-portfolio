(() => {
  'use strict';
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const clamp = n => Math.max(0, Math.min(1,n));
  const ease = n => { n=clamp(n); return n*n*(3-2*n); };
  const mediaPreference=matchMedia('(prefers-reduced-motion: reduce)');
  // A shared preview link can explicitly opt into motion even on Windows hosts
  // that disable OS animations. Normal visitors still keep their system choice.
  const motionParameter=new URLSearchParams(location.search).get('motion');
  let motionChoice=null;
  try{motionChoice=localStorage.getItem('portfolio-motion');}catch{}
  if(['on','reduce','system'].includes(motionParameter)){
    motionChoice=motionParameter;
    try{localStorage.setItem('portfolio-motion',motionChoice);}catch{}
  }
  function isReduced(){return motionChoice==='on'?false:motionChoice==='reduce'?true:mediaPreference.matches;}
  function syncMotionAttribute(){document.documentElement.dataset.motion=motionChoice==='on'?'on':reduced?'reduce':'system';}
  let reduced=isReduced();syncMotionAttribute();
  const projects=window.PORTFOLIO_PROJECTS || [];
  const imageCache=new Map();
  function readyImage(src) {
    if(!imageCache.has(src)) {
      const pending=new Promise(resolve=>{
        const image=new Image();let settled=false;
        const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=image.onerror=null;resolve(ok);};
        const timer=setTimeout(()=>finish(false),15000);
        image.decoding='async';
        image.onload=async()=>{
          // Decode before committing a new scene, rather than blocking its first frame.
          try{await image.decode();finish(true);}catch{finish(false);}
        };
        image.onerror=()=>finish(false);image.src=src;
      });
      imageCache.set(src,pending);
      pending.then(ok=>{if(!ok&&imageCache.get(src)===pending)imageCache.delete(src);});
    }
    return imageCache.get(src);
  }
  function setLoading(panel,loading,message=''){
    panel.setAttribute('aria-busy',String(loading));
    let status=$('.tab-status',panel);
    if(!status){status=document.createElement('p');status.className='tab-status';status.setAttribute('role','status');panel.append(status);}
    status.textContent=loading?'图片加载中…':message;
    status.hidden=!loading&&!message;
  }

  // All movement is local to the section being read. No scroll trapping or pinned scenes.
  const scenes=[];
  let activeScene=null, raf=0, lastTime=0;
  function register(panel,duration,render,next,loop='advance') {
    const scene={panel,duration,render,next,loop,elapsed:0,ready:false,visible:false,inView:false,replayPending:true,manual:false,hover:false,progress:1};
    scenes.push(scene);
    panel.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){scene.hover=true;}});
    panel.addEventListener('pointerleave',()=>{scene.hover=false;kick();});
    panel.addEventListener('focusin',()=>{scene.hover=true;});
    panel.addEventListener('focusout',e=>{if(!panel.contains(e.relatedTarget)){scene.hover=false;kick();}});
    panel.addEventListener('keydown',e=>{
      if(e.code==='Space'&&e.target===panel){e.preventDefault();scene.manual=!scene.manual;kick();}
    });
    return scene;
  }
  function draw(scene,p) {
    scene.progress=p;scene.panel.dataset.progress=p.toFixed(3);scene.render(p);
    const bar=$('.scene-progress i',scene.panel);if(bar)bar.style.transform=`scaleX(${p})`;
  }
  function reset(scene,manual=false) {
    scene.elapsed=0;scene.manual=manual;
    scene.panel.dataset.runs=String(Number(scene.panel.dataset.runs||0)+1);
    if(reduced)draw(scene,1);else if(scene.ready)draw(scene,0);
    kick();
  }
  function updateVisibility() {
    let nearest=null,score=-Infinity;
    for(const scene of scenes){
      const r=scene.panel.getBoundingClientRect();
      const exposed=Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,76));
      const visible=exposed>=Math.min(r.height,innerHeight)*.28;
      const inView=r.bottom>76&&r.top<innerHeight;
      if(!inView && scene.inView){
        scene.manual=false;scene.elapsed=0;scene.replayPending=true;
      }
      if(visible&&!scene.visible&&scene.replayPending){
        scene.elapsed=0;scene.replayPending=false;
        if(scene.ready)draw(scene,reduced?1:0);
      }
      scene.inView=inView;
      scene.visible=visible;
      if(visible){
        const current=exposed/Math.min(r.height,innerHeight)-Math.abs((r.top+r.bottom)/2-innerHeight*.53)/innerHeight;
        if(current>score){nearest=scene;score=current;}
      }
    }
    activeScene=nearest;
    for(const scene of scenes)scene.panel.dataset.active=String(scene===activeScene);
    const range=document.documentElement.scrollHeight-innerHeight;
    $('.reading-progress').style.transform=`scaleX(${range>0?clamp(scrollY/range):0})`;
    let current='';
    for(const section of $$('.section'))if(section.getBoundingClientRect().top<innerHeight*.46)current=section.id;
    $$('nav a').forEach(a=>{if(a.hash==='#'+current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});
    kick();
  }
  function tick(now) {
    raf=0;
    const dt=lastTime?Math.min(80,now-lastTime):0;lastTime=now;
    if(reduced||document.hidden)return;
    let running=false;
    for(const scene of scenes){
      if(!scene.visible||!scene.ready)continue;
      if(scene.elapsed<scene.duration){
        scene.elapsed=Math.min(scene.duration,scene.elapsed+dt);
        draw(scene,clamp(scene.elapsed/scene.duration));
      }
      if(scene.elapsed>=scene.duration&&!scene.manual){
        if(scene.loop==='repeat')reset(scene);else{scene.ready=false;scene.next();}
      }
      if(scene.ready&&(scene.elapsed<scene.duration||!scene.manual))running=true;
    }
    if(!raf&&running)raf=requestAnimationFrame(tick);
  }
  function kick(){
    if(!raf&&!reduced&&!document.hidden){lastTime=0;raf=requestAnimationFrame(tick);}
  }
  let scheduled=false;
  function onScroll(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;updateVisibility();});}
  addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',onScroll);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;lastTime=0;}else updateVisibility();});

  function tabGroup(container,panel,items,select,preload=()=>{}) {
    const buttons=items.map((item,index)=>{
      const button=document.createElement('button');button.type='button';button.className='tab';
      button.id=`${container.id}-${index}`;button.textContent=item.name;button.setAttribute('role','tab');
      button.setAttribute('aria-controls',panel.id);button.setAttribute('aria-selected',String(index===0));button.tabIndex=index===0?0:-1;
      button.addEventListener('pointerenter',()=>preload(index));
      button.addEventListener('focus',()=>preload(index));
      button.addEventListener('pointerdown',()=>preload(index),{passive:true});
      button.addEventListener('click',()=>select(index,true));container.append(button);return button;
    });
    container.addEventListener('keydown',e=>{
      const index=buttons.indexOf(document.activeElement);if(index<0)return;
      let next=index;
      if(e.key==='ArrowRight')next=(index+1)%buttons.length;
      else if(e.key==='ArrowLeft')next=(index+buttons.length-1)%buttons.length;
      else if(e.key==='Home')next=0;
      else if(e.key==='End')next=buttons.length-1;
      else return;
      e.preventDefault();buttons[next].focus();select(next,true);
    });
    return index=>{
      buttons.forEach((b,i)=>{b.setAttribute('aria-selected',String(i===index));b.tabIndex=i===index?0:-1;});
      panel.setAttribute('aria-labelledby',buttons[index].id);
    };
  }

  const effectCopy={
    hair:['一笔，长出新发丝。','在指定区域生成头发，保留人物与背景。'],
    makeup:['参考妆容，一图迁移。','读懂妆容风格，保留原本的人物特征。'],
    flash:['让暗光人像，更出彩。','优化人物补光，呈现闪光灯拍摄质感。'],
    remove:['一句话，移除画面干扰。','指定需要消除的内容，自然补全背景。'],
    camera:['日常照片，也有单反感。','优化光影与景深，让画面更有层次。'],
    gravity:['给静止的衣摆，一阵风。','改变披肩、袖口与飘带，增强画面动势。'],
    roots:['让发根，接上原本发色。','修复发根色差，让染发衔接更自然。'],
    magnet:['把风景，变成纪念。','将照片元素转化为立体冰箱贴风格。']
  };
  let effectIndex=0,effectVersion=0,effectElements=null,effectRequested=null;
  const effectSamples=projects.map(project=>project.samples[0]);
  function preloadEffect(index){
    const sample=effectSamples[index];
    return Promise.all([sample.input,sample.output,sample.reference,sample.mask].filter(Boolean).map(readyImage));
  }
  const effectPanel=$('#effect-panel');
  const effectScene=register(effectPanel,3500,renderEffect,()=>{},'repeat');
  const setEffectTab=tabGroup($('#effect-tabs'),effectPanel,projects,selectEffect,preloadEffect);
  async function selectEffect(index,manual=false) {
    if(manual&&(effectRequested===index||(effectRequested===null&&effectScene.ready&&effectIndex===index))){effectScene.manual=true;return;}
    const token=++effectVersion;effectRequested=index;
    effectScene.ready=false;setEffectTab(index);setLoading(effectPanel,true);
    const project=projects[index];if(!project)return;
    const sample=effectSamples[index];
    const loaded=await preloadEffect(index);
    if(token!==effectVersion)return;
    effectRequested=null;
    if(loaded.some(ok=>!ok)){
      setEffectTab(effectIndex);setLoading(effectPanel,false,'图片加载失败，请重试。');
      effectScene.ready=!!effectElements;effectScene.manual=true;kick();return;
    }
    effectIndex=index;
    const media=$('#effect-media');media.style.setProperty('--photo-ratio',sample.width/sample.height);
    media.innerHTML=`<img class="effect-input" src="${sample.input}" alt="${project.name}输入原图">${sample.mask?`<img class="effect-local-output" src="${sample.output}" alt="" aria-hidden="true" style="mask-image:url('${sample.mask}');-webkit-mask-image:url('${sample.mask}')"><i class="generation-shimmer" aria-hidden="true" style="mask-image:url('${sample.mask}');-webkit-mask-image:url('${sample.mask}')"></i>`:''}<img class="effect-output" src="${sample.output}" alt="${project.name}生成结果">${sample.paths?`<svg class="mask-trace" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${sample.paths.map(path=>`<path d="${path}"/>`).join('')}</svg><i class="mask-brush" aria-hidden="true"></i>`:''}<i class="effect-wipe" aria-hidden="true"></i>`;
    const paths=$$('.mask-trace path',media).map(path=>{const length=path.getTotalLength();path.style.strokeDasharray=length;return {path,length};});
    effectElements={output:$('.effect-output',media),local:$('.effect-local-output',media),shimmer:$('.generation-shimmer',media),trace:$('.mask-trace',media),brush:$('.mask-brush',media),paths,total:paths.reduce((s,p)=>s+p.length,0),wipe:$('.effect-wipe',media),
      reference:$('#effect-reference'),bridge:$('#makeup-transfer'),
      state:$('#effect-state'),phases:[],phase:-1};
    effectElements.scan=$('.reference-scan',effectElements.reference);
    effectElements.bridgePath=$('path',effectElements.bridge);effectElements.dot=$('circle',effectElements.bridge);
    effectElements.bridgeLength=effectElements.bridgePath.getTotalLength();
    $('.effect-background').style.backgroundImage=`url("${sample.output}")`;
    $('#effect-name').textContent=project.name;
    const copy=effectCopy[project.slug]||[project.title,project.description];
    $('#effect-headline').textContent=copy[0];$('#effect-description').textContent=copy[1];
    const reference=$('#effect-reference');reference.hidden=!sample.reference;
    if(sample.reference){$('img',reference).src=sample.reference;$('img',reference).alt=`${project.name}参考妆容`;}
    $('#makeup-transfer').toggleAttribute('hidden',!sample.reference);
    const stages=project.slug==='hair'?['输入原图','绘制轨迹','局部生成']:project.slug==='makeup'?['输入原图','参考妆容','迁移结果']:['输入原图','效果生成','生成结果'];
    $('#effect-sequence').innerHTML=stages.map((s,i)=>`<span data-phase="${i}">${s}</span>`).join('<i aria-hidden="true">→</i>');
    effectElements.phases=$$('#effect-sequence [data-phase]');
    effectPanel.dataset.project=project.slug;effectPanel.dataset.sample=sample.id;setEffectTab(index);
    setLoading(effectPanel,false);effectScene.ready=true;reset(effectScene,manual);
    if(reduced||!effectScene.visible)draw(effectScene,1);
    updateVisibility();
  }
  function renderEffect(t) {
    if(!effectElements)return;
    const e=effectElements,project=projects[effectIndex],hair=!!e.trace;
    const makeup=project.slug==='makeup';
    const reveal=ease((t-(hair?.68:makeup?.43:.22))/(hair?.14:makeup?.28:.35));
    e.output.style.opacity=hair?reveal:1;
    e.output.style.clipPath=hair?'none':`inset(0 ${(1-reveal)*100}% 0 0)`;
    e.wipe.style.left=`${reveal*100}%`;e.wipe.style.opacity=!hair&&reveal>.01&&reveal<.99?'1':'0';
    if(hair){
      const trace=clamp((t-.14)/.33);let remaining=e.total*trace,active=null;
      e.trace.style.opacity=(t<.12?0:1-ease((t-.49)/.18)).toFixed(3);
      for(const item of e.paths){const amount=Math.max(0,Math.min(item.length,remaining));const offset=item.length-amount;if(offset!==item.offset){item.path.style.strokeDashoffset=offset;item.offset=offset;}if(remaining>=0&&remaining<item.length)active={...item,amount};remaining-=item.length;}
      e.brush.style.opacity=t>.14&&t<.47&&active?'1':'0';
      if(active){const p=active.path.getPointAtLength(active.amount);e.brush.style.left=`${p.x/10}%`;e.brush.style.top=`${p.y/10}%`;}
      if(e.local){e.local.style.opacity=ease((t-.48)/.18);}
      if(e.shimmer){e.shimmer.style.opacity=t>.47&&t<.72?String(Math.sin(Math.PI*(t-.47)/.25)*.5):'0';e.shimmer.style.backgroundPosition=`${180-clamp((t-.47)/.25)*280}% 50%`;}
    }
    if(makeup){
      const reference=e.reference,read=ease((t-.12)/.12),transfer=clamp((t-.26)/.2);
      reference.style.opacity=String(reduced?1:read);reference.style.transform=`translateY(${(1-read)*12}px) scale(${.94+read*.06})`;
      reference.classList.toggle('is-reading',t>.18&&t<.44);
      e.scan.style.top=`${clamp((t-.18)/.24)*100}%`;
      const bridge=e.bridge;bridge.style.opacity=t>.25&&t<.5?String(Math.min(1,transfer*4)*(1-ease((t-.43)/.07))):'0';
      e.bridgePath.style.strokeDashoffset=String(1-transfer);
      const dot=e.dot,point=e.bridgePath.getPointAtLength(e.bridgeLength*transfer);dot.setAttribute('cx',point.x);dot.setAttribute('cy',point.y);
    }
    const state=t<.14?'原图':hair&&t<.48?'绘制轨迹':hair&&t<.8?'局部生成':makeup&&t<.43?'读取参考妆容':reveal<.99?'效果生成':'生成效果';
    if(e.state.textContent!==state)e.state.textContent=state;
    const phase=t<.14?0:hair?(t<.48?1:2):makeup?(t<.43?1:2):(reveal<.99?1:2);
    if(e.phase!==phase){e.phase=phase;e.phases.forEach(el=>el.classList.toggle('is-current',Number(el.dataset.phase)===phase));}
  }

  const workflows=[
    {name:'一句话消除',image:'assets/workflow-remove.webp',ratio:1775/947,description:['输入照片与文字','定位需要修改的内容','生成与原图融合的结果'],focus:[[3,7,36,44],[4,54,53,42],[65,54,32,42]],phases:['输入与配置','消除与生成','结果验证']},
    {name:'发型迁移',image:'assets/workflow-hair.webp',ratio:1526/1170,description:['输入人物与参考发型','搭建发型迁移流程','对比并验证生成结果'],focus:[[2,2,57,40],[3,43,89,28],[4,72,91,26]],phases:['人物与参考输入','工作流编排','结果对比']},
    {name:'衣服反重力',image:'assets/workflow-gravity.webp',ratio:1802/1092,description:['输入原始人物照片','调整衣物形态与动势','检查细节与人物保留'],focus:[[2,3,94,43],[3,53,44,44],[48,53,48,44]],phases:['输入与参数','生成流程','效果验证']}
  ];
  let workflowIndex=0,workflowVersion=0,workflowRequested=null;
  const workflowPanel=$('#workflow-panel');
  const workflowScene=register(workflowPanel,3500,renderWorkflow,()=>selectWorkflow((workflowIndex+1)%workflows.length));
  const setWorkflowTab=tabGroup($('#workflow-tabs'),workflowPanel,workflows,selectWorkflow,index=>readyImage(workflows[index].image));
  async function selectWorkflow(index,manual=false){
    if(manual&&(workflowRequested===index||(workflowRequested===null&&workflowScene.ready&&workflowIndex===index))){workflowScene.manual=true;return;}
    const token=++workflowVersion;workflowRequested=index;workflowScene.ready=false;
    setWorkflowTab(index);setLoading(workflowPanel,true);
    const w=workflows[index],loaded=await readyImage(w.image);if(token!==workflowVersion)return;
    workflowRequested=null;
    if(!loaded){setLoading(workflowPanel,false,'图片加载失败，请重试。');setWorkflowTab(workflowIndex);workflowScene.ready=true;workflowScene.manual=true;kick();return;}
    workflowIndex=index;$('#workflow-image').src=w.image;$('#workflow-image').alt=`${w.name}的真实 ComfyUI 工作流截图`;
    $('.workflow-canvas').style.setProperty('--workflow-ratio',w.ratio);
    fitWorkflow();
    $('#workflow-name').textContent=w.name;$('#workflow-description').replaceChildren(...w.description.flatMap((s,i)=>i?[document.createElement('br'),document.createTextNode(s)]:[document.createTextNode(s)]));
    workflowPanel.dataset.project=String(index);setWorkflowTab(index);setLoading(workflowPanel,false);workflowScene.ready=true;reset(workflowScene,manual);
    renderWorkflow();
    readyImage(workflows[(index+1)%workflows.length].image);
    if(reduced||!workflowScene.visible)draw(workflowScene,1);updateVisibility();
  }
  function fitWorkflow(){
    const visual=$('.workflow-visual'),canvas=$('.workflow-canvas'),ratio=workflows[workflowIndex].ratio;
    const width=Math.min(visual.clientWidth,visual.clientHeight*ratio);
    canvas.style.width=`${width}px`;canvas.style.height=`${width/ratio}px`;
  }
  new ResizeObserver(fitWorkflow).observe($('.workflow-visual'));
  function renderWorkflow(){
    // Only the selected workflow changes; the screenshot itself remains still.
    $('.workflow-canvas').style.transform='none';
    $('#workflow-phase').textContent='流程全貌';
  }

  const agents=[{name:'自动挂载训练Agent'},{name:'AI项目结项Agent'}];
  const trainingSteps=[
    ['整理训练素材',['导入任务与训练素材','检查配对、命名及目录','确认后修正问题、补齐标注'],'产出：校验通过的素材'],
    ['配置训练',['选择模型、预设与训练参数','设置环境与权重保存间隔','确认 GPU 与资源调度策略'],'产出：训练配置与资源策略'],
    ['配置跑图验证',['解析工作流，绑定输入输出','确认 LoRA、Prompt 与测例','选择测试权重、检查配置'],'产出：验证计划（可跳过）'],
    ['确认并执行',['用户确认后调度资源、训练','跟踪进度，按计划跑图验证','保存产物、回收资源并通知'],'交付：LoRA、验证结果与状态']
  ];
  const closingSteps=[
    ['确认项目与终稿',['输入群名和项目名','找到最终采用版本','确认终稿后填写结项表'],'产出：已确认的结项记录'],
    ['实跑验收与归档',['确认工作流与输出','整理后实跑验收','归档工作流与 LoRA'],'产出：验收通过的归档材料'],
    ['整理并交付资料',['填写 Style 与详细传参表','关联结项记录，读回核对','交付路径、链接和修改说明'],'产出：完整的交付资料']
  ];
  function stepMarkup(step,index){return `<article class="flow-card" data-step="${index}"><span class="step-number">${String(index+1).padStart(2,'0')}</span><h4>${step[0]}</h4><ul>${step[1].map(s=>`<li>${s}</li>`).join('')}</ul><p class="flow-output">${step[2]}</p></article>`;}
  let agentIndex=0,agentStep=-1;
  const agentPanel=$('#agent-panel');
  const agentScene=register(agentPanel,3500,renderAgent,()=>selectAgent((agentIndex+1)%agents.length));
  const setAgentTab=tabGroup($('#agent-tabs'),agentPanel,agents,selectAgent);
  function selectAgent(index,manual=false){
    if(manual&&agentScene.ready&&agentIndex===index){agentScene.manual=true;return;}
    agentIndex=index;agentStep=-1;
    $('#agent-name').textContent=agents[index].name;
    $('#agent-flow').innerHTML=index===0?`<div class="flow training-flow">${trainingSteps.map(stepMarkup).join('')}</div>`:
      `<div class="flow closing-flow">${closingSteps.map(stepMarkup).join('')}<div class="decision" data-step="3"><span>需要后端<br>需求吗？</span></div><div class="flow-outcomes"><span class="branch-arrows" aria-hidden="true"><i>→</i><i>→</i></span><article class="flow-outcome" data-step="4"><small>暂不需要</small><h4>本次整理完成</h4></article><article class="flow-outcome" data-step="4"><small>需要后端需求</small><p>生成并校对飞书需求文档</p><p>返回飞书文档链接</p></article></div></div>`;
    $('#agent-note').textContent=index===0?'验证可按需跳过；素材修正、任务提交与产物保存保留确认步骤。':'沿用已确认的结项材料；仅在明确需要时生成后端需求文档。';
    $('.flow-scroll').scrollLeft=0;agentScene.userPanning=false;agentPanel.dataset.project=String(index);setAgentTab(index);agentScene.ready=true;reset(agentScene,manual);
    if(reduced||!agentScene.visible)draw(agentScene,1);updateVisibility();
  }
  function renderAgent(t){
    const steps=agentIndex===0?4:5;
    // Scale the card/arrow sequence proportionally with the full scene duration.
    const elapsed=t*1400;
    $$('[data-step]',agentPanel).forEach(el=>{
      const n=Number(el.dataset.step),appear=reduced?1:ease((elapsed-n*210)/100),edge=reduced?1:ease((elapsed-n*210-125)/65);
      el.style.setProperty('--node-opacity',appear.toFixed(3));
      el.style.setProperty('--node-shift',`${(1-appear)*14}px`);
      el.style.setProperty('--edge-opacity',edge.toFixed(3));
      el.style.setProperty('--edge-scale',edge.toFixed(3));
    });
    const branch=$('.flow-outcomes',agentPanel);
    if(branch)branch.style.setProperty('--edge-opacity',reduced?'1':ease((elapsed-755)/65).toFixed(3));
    const step=reduced||elapsed>steps*210?-1:Math.min(steps-1,Math.floor(elapsed/210));
    if(step===agentStep)return;agentStep=step;
    $$('[data-step]',agentPanel).forEach(el=>el.classList.toggle('is-current',Number(el.dataset.step)===step));
    // Flow text remains visible; mobile panning follows the reading step only when untouched.
    const target=$(`[data-step="${step}"]`,agentPanel),scroller=$('.flow-scroll');
    if(target&&!reduced&&!agentScene.userPanning&&!agentScene.hover&&scroller.scrollWidth>scroller.clientWidth){
      const x=target.offsetLeft-scroller.offsetLeft-scroller.clientWidth/2+target.offsetWidth/2;
      scroller.scrollTo({left:Math.max(0,x),behavior:'smooth'});
    }
  }
  $('.flow-scroll').addEventListener('touchstart',()=>{agentScene.userPanning=true;},{passive:true});
  $('.flow-scroll').addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY))agentScene.userPanning=true;},{passive:true});

  const counterFrames=new Map();
  function animateCounter(el){
    if(el.dataset.counted)return;el.dataset.counted='true';const target=Number(el.dataset.count);
    if(reduced){el.textContent=target.toLocaleString('en-US');return;}
    const start=performance.now();
    function frame(now){const p=clamp((now-start)/1200);el.textContent=Math.round(target*(1-(1-p)**3)).toLocaleString('en-US');if(p<1)counterFrames.set(el,requestAnimationFrame(frame));else counterFrames.delete(el);}
    counterFrames.set(el,requestAnimationFrame(frame));
  }
  const counters=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){animateCounter(entry.target);counters.unobserve(entry.target);}});},{threshold:.6});
  $$('[data-count]').forEach(el=>counters.observe(el));

  mediaPreference.addEventListener('change',()=>{
    reduced=isReduced();syncMotionAttribute();
    if(reduced){cancelAnimationFrame(raf);raf=0;for(const [el,id] of counterFrames){cancelAnimationFrame(id);el.textContent=Number(el.dataset.count).toLocaleString('en-US');}counterFrames.clear();scenes.forEach(s=>draw(s,1));}
    else{scenes.forEach(s=>{s.elapsed=0;});updateVisibility();}
  });
  selectEffect(0);selectWorkflow(0);selectAgent(0);updateVisibility();
})();
