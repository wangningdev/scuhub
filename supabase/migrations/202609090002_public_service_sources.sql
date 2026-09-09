begin;
insert into public.sources(id,name,list_url,parser,default_category,default_audience,enabled)
values
 ('press','四川大学出版社教材通知','https://press.scu.edu.cn/tzgg.htm','press','教务学习',array['undergraduate'],true),
 ('security','四川大学保卫处','https://bwc.scu.edu.cn/tzgg.htm','security','生活服务',array['undergraduate','graduate'],true),
 ('archives','四川大学档案馆','https://archives.scu.edu.cn/zxxx.htm','archives','校园办事',array['undergraduate','graduate'],true),
 ('mental-health','四川大学心理健康教育中心','https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102','mental-health','生活服务',array['undergraduate','graduate'],true)
on conflict(id) do update set name=excluded.name,list_url=excluded.list_url,parser=excluded.parser,
 default_category=excluded.default_category,default_audience=excluded.default_audience,enabled=true;
commit;
