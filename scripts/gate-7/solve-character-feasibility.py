"""Offline MILP diagnostic, not an application dependency or a replacement scoring engine."""
import json
import pathlib
import sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'node_modules/.gate7-diagnostic-python'))
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csr_matrix

for path in (ROOT/'review/gate-7-world-character-rebuild-mega/feasibility').glob('*.problem.json'):
    data=json.loads(path.read_text(encoding='utf-8'))
    n=len(data['variables'])
    group_matrix=np.zeros((data['groups'],n+1))
    for i,v in enumerate(data['variables']): group_matrix[v['group'],i]=1
    group=LinearConstraint(csr_matrix(group_matrix),np.ones(data['groups']),np.ones(data['groups']))
    cost=np.zeros(n+1);cost[-1]=-1
    bounds=Bounds(np.r_[np.zeros(n),-10000],np.r_[np.ones(n),10000])
    results=[]
    for target in data['targets']:
        matrix=np.array([c['coefficients']+[1] for c in target['constraints']])
        upper=np.array([-c['constant'] for c in target['constraints']])
        margins=LinearConstraint(csr_matrix(matrix),np.full(len(upper),-np.inf),upper)
        relaxed=milp(cost,integrality=np.zeros(n+1),bounds=bounds,constraints=[group,margins],options={'time_limit':30})
        row={'characterId':target['id'],'relaxedStatus':int(relaxed.status),'relaxedBestMargin':float(-relaxed.fun) if relaxed.fun is not None else None}
        if relaxed.x is not None:
            row['relaxedDiagnosticVector']={d:float(data['baseVector'][i]+sum(relaxed.x[j]*v['delta'][i] for j,v in enumerate(data['variables']))) for i,d in enumerate(data['dimensions'])}
            row['limitingComparators']=[target['constraints'][i]['other'] for i,value in enumerate(matrix@relaxed.x-upper) if abs(value)<1e-5]
        if relaxed.x is not None and relaxed.x[-1]>1e-7:
            integer=milp(cost,integrality=np.r_[np.ones(n),0],bounds=bounds,constraints=[group,margins],options={'time_limit':30,'mip_rel_gap':0.001})
            row.update(integerStatus=int(integer.status),integerMargin=float(-integer.fun) if integer.fun is not None else None)
            if integer.x is not None and integer.x[-1]>1e-7:
                row['answers']=[v['answer'] for i,v in enumerate(data['variables']) if integer.x[i]>0.5]
        results.append(row)
        print(json.dumps({k:v for k,v in row.items() if k!='answers'},ensure_ascii=False),flush=True)
    path.with_name(path.name.replace('.problem.json','.solutions.json')).write_text(json.dumps({'testId':data['testId'],'results':results},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
