begin;

insert into public.sources(id,name,list_url,parser,default_category,default_audience,enabled,updated_at)
values
 ('jwc','四川大学教务处','https://jwc.scu.edu.cn/tzgg.htm','jwc','教务学习',array['undergraduate'],true,now()),
 ('gs','四川大学研究生院','https://gs.scu.edu.cn/','gs','教务学习',array['graduate'],true,now()),
 ('xgb','四川大学党委学生工作部','https://xgb.scu.edu.cn/index/tzgg.htm','xgb','校园办事',array['undergraduate','graduate'],true,now()),
 ('ygb','四川大学研究生工作部','https://ygb.scu.edu.cn/tzgg.htm','ygb','校园办事',array['graduate'],true,now()),
 ('career','四川大学就业指导中心','https://jy.scu.edu.cn/index/index/newslist.html?data=MQ','career','就业实习',array['undergraduate','graduate'],true,now()),
 ('tuanwei','共青团四川大学委员会','https://tuanwei.scu.edu.cn/index/gg.htm','tuanwei','生活服务',array['undergraduate','graduate'],true,now()),
 ('kyy','四川大学科学技术发展研究院','https://kyy.scu.edu.cn/index/kyxm_tzgg.htm','kyy','科研竞赛',array['graduate'],true,now()),
 ('campus-events','四川大学体育学院','https://pe.scu.edu.cn/index/tzgg.htm','campus-events','生活服务',array['undergraduate','graduate'],true,now()),
 ('library-feed','四川大学图书馆服务通知','https://lib.scu.edu.cn/engine2/general/more?appId=12172124&websiteId=949080&wfwfid=23112&pageId=2299562&typeId=32063411&currentBranch=0','library-json','教务学习',array['undergraduate','graduate'],true,now()),
 ('health','四川大学校医院学生医保政策','https://xyy.scu.edu.cn/xsyb/zxzc.htm','health','校园办事',array['undergraduate','graduate'],true,now()),
 ('competition','四川大学学科竞赛管理','https://xkjs.scu.edu.cn/prod-api/home/notice/list?pageNum=1&pageSize=30','competition-json','科研竞赛',array['undergraduate','graduate'],true,now()),
 ('mental-health','四川大学心理健康教育中心','https://xljkjyzx.scu.edu.cn/homePageList.jsp?urltype=tree.TreeTempUrl&wbtreeid=1102','mental-health','生活服务',array['undergraduate','graduate'],false,now()),
 ('press','四川大学出版社','https://press.scu.edu.cn/tzgg.htm','press','教务学习',array['undergraduate'],false,now()),
 ('logistics','四川大学后勤保障部','https://hqbzb.scu.edu.cn/tzgg/zytz.htm','logistics','生活服务',array['undergraduate','graduate'],false,now()),
 ('security','四川大学保卫处','https://bwc.scu.edu.cn/tzgg.htm','security','生活服务',array['undergraduate','graduate'],false,now()),
 ('archives','四川大学档案馆','https://archives.scu.edu.cn/zxxx.htm','archives','校园办事',array['undergraduate','graduate'],false,now()),
 ('finance','四川大学财务处学生服务','https://scufd.scu.edu.cn/xwgg.htm','finance','校园办事',array['undergraduate','graduate'],false,now())
on conflict(id) do update set
  name=excluded.name,
  list_url=excluded.list_url,
  parser=excluded.parser,
  default_category=excluded.default_category,
  default_audience=excluded.default_audience,
  enabled=excluded.enabled,
  updated_at=now()
where (sources.name,sources.list_url,sources.parser,sources.default_category,sources.default_audience,sources.enabled)
  is distinct from (excluded.name,excluded.list_url,excluded.parser,excluded.default_category,excluded.default_audience,excluded.enabled);

commit;
