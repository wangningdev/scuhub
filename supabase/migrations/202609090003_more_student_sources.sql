begin;
insert into public.sources(id,name,list_url,parser,default_category,default_audience,enabled)
values
 ('library-feed','四川大学图书馆服务通知','https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0','library-json','教务学习',array['undergraduate','graduate'],true),
 ('finance','四川大学财务处学生服务','https://scufd.scu.edu.cn/xwgg.htm','finance','校园办事',array['undergraduate','graduate'],true)
on conflict(id) do update set name=excluded.name,list_url=excluded.list_url,parser=excluded.parser,
 default_category=excluded.default_category,default_audience=excluded.default_audience,enabled=true;
commit;
