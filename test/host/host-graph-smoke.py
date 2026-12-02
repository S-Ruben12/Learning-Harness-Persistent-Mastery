"""Integration against an already-running disposable v0.7.0 host; never live data."""
import json
import os
import pathlib
import urllib.request
BASE=os.environ.get('LH_URL','http://127.0.0.1:4870')
def request(route, method='GET', payload=None):
    data=None if payload is None else json.dumps(payload).encode()
    req=urllib.request.Request(BASE+route,data=data,method=method,headers={'content-type':'application/json'})
    with urllib.request.urlopen(req,timeout=45) as response:
        return json.load(response)
def call(op,input=None):
    return request('/api/plugins/learnharness-mastery/call','POST',{'operation':op,'input':input})['result']
listing=request('/api/plugins')
assert os.environ.get('LH_DISPOSABLE')=='1', 'Refusing to run: point LH_URL at a disposable LearnHarness copy and set LH_DISPOSABLE=1'
row=next(p for p in listing['plugins'] if p['id']=='learnharness-mastery')
assert row['enabled'] and row['status']=='active',row
snapshot=call('graph-report',{})
root=pathlib.Path(listing['directory']).parent
expected={json.loads(line)['id'] for line in (root/'graph/nodes.jsonl').read_text().splitlines() if line.strip()}
actual={n['id'] for n in snapshot['nodes']}
assert expected==actual,(len(expected),len(actual))
assert len(actual)==len(snapshot['nodes'])
assert all(n['level'] is None for n in snapshot['nodes'] if n['eventCount']==0), 'coverage alone never creates a level'
assert any(n['lastStudiedAt'] is not None for n in snapshot['nodes'])
node=snapshot['nodes'][0]
configured=call('graph-configure',{'nodeId':node['id'],'folder':'Smoke test / General topic','facets':['Explain','Apply','Transfer'],'prerequisites':[]})
assert next(n for n in configured['nodes'] if n['id']==node['id'])['folder']=='Smoke test / General topic'
request('/api/plugins/learnharness-mastery','PUT',{'enabled':False})
request('/api/plugins/learnharness-mastery','PUT',{'enabled':True})
again=call('graph-report',{})
assert next(n for n in again['nodes'] if n['id']==node['id'])['facets']==['Explain','Apply','Transfer']
export=call('graph-export',{})
assert len(export['snapshot']['nodes'])==len(expected) and node['id'] in export['markdown']
with urllib.request.urlopen(BASE+'/api/plugins/learnharness-mastery/assets/assets/graph-view.js',timeout=30) as asset:
    assert b'export function mountGraphView' in asset.read()
disk=json.loads((root/'plugins/learnharness-mastery/data/mastery-snapshot.json').read_text())
# The file is only rewritten when mastery content changes, so compare content, not the report time.
assert disk['nodes']==export['snapshot']['nodes'] and disk['generatedAt']<=export['snapshot']['generatedAt']
print(json.dumps({'host':'LearnHarness v0.7.0','graph_nodes':len(actual),'dated_nodes':sum(n['lastStudiedAt'] is not None for n in snapshot['nodes']),'topic_folders':len({n['folder'] for n in snapshot['nodes']}),'nodes_without_evidence_unassessed':True,'nodes_with_evidence':sum(n['eventCount']>0 for n in snapshot['nodes']),'configuration_persisted':True,'snapshot_matches_export':True}))
