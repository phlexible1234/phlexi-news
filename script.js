const demoPosts=[
{cat:"Politics",title:"Understanding the issues shaping public conversations",desc:"A clear, balanced look at the policy questions and public debates making headlines.",date:"Sample story",time:"5 min read",img:"https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=900&q=85"},
{cat:"Entertainment",title:"Creative voices putting African stories in the spotlight",desc:"From music to film, discover the talent and ideas influencing popular culture.",date:"Sample story",time:"4 min read",img:"https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=900&q=85"},
{cat:"Sports",title:"The moments, players and rivalries fans are talking about",desc:"A round-up of sporting conversations capturing attention.",date:"Sample story",time:"3 min read",img:"https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=900&q=85"},
{cat:"Technology",title:"Everyday technology: ideas changing how we connect",desc:"A practical look at digital tools and emerging trends.",date:"Sample story",time:"6 min read",img:"https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=900&q=85"},
{cat:"Business",title:"Small business lessons for a fast-changing economy",desc:"Useful perspectives for entrepreneurs, creators and anyone building something.",date:"Sample story",time:"4 min read",img:"https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=900&q=85"},
{cat:"Lifestyle",title:"Finding balance in a busy digital world",desc:"Simple ideas for making room for focus, rest and meaningful moments.",date:"Sample story",time:"3 min read",img:"https://images.unsplash.com/photo-1499209974431-9dddcece7f88?auto=format&fit=crop&w=900&q=85"},
{cat:"Education",title:"Learning opportunities, student life and ideas for growth",desc:"Helpful information for students, families and lifelong learners.",date:"Sample story",time:"4 min read",img:"https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=85"}];
let posts=demoPosts,category="All";
const grid=document.querySelector("#storyGrid"),search=document.querySelector("#search");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function draw(){
 if(!grid)return;
 const q=(search?.value||"").toLowerCase();
 const list=posts.filter(p=>(category==="All"||p.cat===category)&&(`${p.cat} ${p.title} ${p.desc}`).toLowerCase().includes(q));
 grid.innerHTML=list.map(p=>`<article class="story-card"><a href="article.html?id=${encodeURIComponent(p.id||"")}&story=${encodeURIComponent(p.demoIndex??"")}"><div class="story-img" style="background-image:url('${esc(p.img)}')"><span>${esc(p.cat.toUpperCase())}</span></div></a><div class="date">${esc(p.date)} · ${esc(p.time)}</div><h3><a href="article.html?id=${encodeURIComponent(p.id||"")}&story=${encodeURIComponent(p.demoIndex??"")}">${esc(p.title)}</a></h3><p>${esc(p.desc)}</p><a class="read" href="article.html?id=${encodeURIComponent(p.id||"")}&story=${encodeURIComponent(p.demoIndex??"")}">READ STORY ↗</a></article>`).join("");
 const empty=document.querySelector("#empty");if(empty)empty.hidden=list.length>0;
}
document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));b.classList.add("active");category=b.dataset.cat;draw()});
search?.addEventListener("input",draw);
document.querySelector("#menuButton")?.addEventListener("click",()=>document.querySelector("#mobileNav")?.classList.toggle("open"));
const date=document.querySelector("#date");if(date)date.textContent=new Date().toLocaleDateString("en-NG",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
const year=document.querySelector("#year");if(year)year.textContent=new Date().getFullYear();
async function loadLiveArticles(){
 if(!window.phlexiSupabaseReady||!window.phlexiSupabase)return;
 const {data,error}=await window.phlexiSupabase.from("articles").select("id,title,category,excerpt,image_url,created_at,published_at,body,author").eq("status","published").order("published_at",{ascending:false});
 if(error){console.warn("Phlexi~News stories could not be loaded:",error.message);return;}
 if(data?.length){posts=data.map(a=>({id:a.id,cat:a.category,title:a.title,desc:a.excerpt,date:new Date(a.published_at||a.created_at).toLocaleDateString("en-NG",{day:"numeric",month:"short",year:"numeric"}),time:"News",img:a.image_url||"https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=85"}));draw();}
}
document.querySelector("#newsletterForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const note=document.querySelector("#newsletterNote"),email=document.querySelector("#email").value.trim();
 if(!window.phlexiSupabaseReady||!window.phlexiSupabase){note.textContent="Newsletter is not connected yet. Please try again later.";return;}
 note.textContent="Submitting…";
 const {error}=await window.phlexiSupabase.from("newsletter_subscribers").insert({email});
 note.textContent=error?(error.code==="23505"?"This email is already subscribed.":"Sorry, we could not save your subscription. Please try again."):"Thank you for subscribing to Phlexi~News!";
 if(!error)e.target.reset();
});
draw();loadLiveArticles();
