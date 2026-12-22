/* Turn an assistant's Markdown answer into safe HTML.
 * The hosted page loads marked and DOMPurify from a CDN and uses them. When either is missing (the offline
 * copy, a blocked CDN), a small built-in renderer is used instead: every character is escaped first, then
 * headings, lists, tables, fenced code, bold, italics and inline code are added. Links stay as plain text. */
(function(root){
  "use strict";
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const inline=s=>esc(s).split(/(`[^`]+`)/).map(p=>/^`[^`]+`$/.test(p)?"<code>"+p.slice(1,-1)+"</code>"
    :p.replace(/\*\*(?=\S)(.+?)\*\*/g,"<strong>$1</strong>").replace(/(^|[^\w*])\*(?=\S)([^*]+?)\*(?!\w)/g,"$1<em>$2</em>").replace(/(^|[^\w])_(?=\S)([^_]+?)_(?!\w)/g,"$1<em>$2</em>")).join("");
  const cells=l=>l.trim().replace(/^\||\|$/g,"").split("|").map(x=>inline(x.trim()));
  const ITEM=/^(\s*)([-*•]|\d+[.)])\s+(.*)$/, BLOCK=/^(#{1,6}\s|```|\s*([-*•]|\d+[.)])\s+|\s*\||\s*(-{3,}|\*{3,})\s*$)/;
  function list(items){
    let html="";const stack=[];
    for(const {indent,ordered,text} of items){
      while(stack.length&&indent<stack[stack.length-1].indent&&stack.length>1)html+="</li></"+stack.pop().tag+">";
      const top=stack[stack.length-1];
      if(!top||indent>top.indent+1){const tag=ordered?"ol":"ul";html+="<"+tag+">";stack.push({indent,tag});}
      else html+="</li>";
      html+="<li>"+inline(text);
    }
    while(stack.length)html+="</li></"+stack.pop().tag+">";
    return html;
  }
  function basic(text){
    const L=String(text??"").replace(/\r\n?/g,"\n").split("\n"),out=[];
    for(let i=0;i<L.length;){
      const l=L[i];let m;
      if(!l.trim()){i++;continue;}
      if((m=l.match(/^\s*```\s*([\w-]*)/))){
        const body=[];i++;while(i<L.length&&!/^\s*```\s*$/.test(L[i]))body.push(L[i++]);i++;
        out.push("<pre><code"+(m[1]?' class="language-'+m[1]+'"':"")+">"+esc(body.join("\n"))+"</code></pre>");continue;
      }
      if((m=l.match(/^(#{1,6})\s+(.*?)\s*#*$/))){out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);i++;continue;}
      if(/^\s*(-{3,}|\*{3,})\s*$/.test(l)){out.push("<hr>");i++;continue;}
      if(/^\s*\|/.test(l)&&/^\s*\|?[\s:|-]*-[\s:|-]*$/.test(L[i+1]||"")){
        const head=cells(l),rows=[];i+=2;while(i<L.length&&/^\s*\|/.test(L[i]))rows.push(cells(L[i++]));
        out.push("<table><thead><tr>"+head.map(c=>"<th>"+c+"</th>").join("")+"</tr></thead><tbody>"+rows.map(r=>"<tr>"+r.map(c=>"<td>"+c+"</td>").join("")+"</tr>").join("")+"</tbody></table>");continue;
      }
      if(ITEM.test(l)){
        const items=[];
        while(i<L.length&&L[i].trim()){
          if((m=L[i].match(ITEM)))items.push({indent:m[1].length,ordered:/\d/.test(m[2]),text:m[3]});
          else if(BLOCK.test(L[i]))break;
          else items[items.length-1].text+=" "+L[i].trim();
          i++;
        }
        out.push(list(items));continue;
      }
      const para=[l.trim()];i++;while(i<L.length&&L[i].trim()&&!BLOCK.test(L[i]))para.push(L[i++].trim());
      out.push("<p>"+para.map(inline).join("<br>")+"</p>");
    }
    return out.join("\n");
  }
  const html=text=>root.DOMPurify&&root.marked?root.DOMPurify.sanitize(root.marked.parse(String(text??""))):basic(text);
  const api={html,basic};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHMarkdown=api;
})(typeof window!=="undefined"?window:globalThis);
