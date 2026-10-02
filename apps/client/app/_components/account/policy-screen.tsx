'use client';

import { useEffect, useState } from 'react';
import type { PublicPolicyView, ScreenId } from '../client-contract';
import { BackButton, Topbar } from '../navigation/client-chrome';

interface PolicyScreenProps {
  readonly screen: Extract<ScreenId, 'privacy' | 'terms' | 'support'>;
  readonly onNavigate: (path: string) => void;
}

const EMPTY_POLICY: PublicPolicyView = {
  operatorName: null,
  supportEmail: null,
  effectiveDate: null,
  icpNumber: null,
};

function OperatorLine({ policy }: { readonly policy: PublicPolicyView }) {
  return (
    <dl>
      <div>
        <dt>运营主体</dt>
        <dd>{policy.operatorName ?? '尚未完成上线配置'}</dd>
      </div>
      <div>
        <dt>生效日期</dt>
        <dd>{policy.effectiveDate ?? '尚未完成上线配置'}</dd>
      </div>
      {policy.icpNumber ? (
        <div>
          <dt>备案信息</dt>
          <dd>{policy.icpNumber}</dd>
        </div>
      ) : null}
    </dl>
  );
}

export function PolicyScreen({ screen, onNavigate }: PolicyScreenProps) {
  const [policy, setPolicy] = useState<PublicPolicyView>(EMPTY_POLICY);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/public/policy', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok) setPolicy((await response.json()) as PublicPolicyView);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const title = screen === 'privacy' ? '隐私政策' : screen === 'terms' ? '用户协议' : '联系支持';
  return (
    <div className="account-page-shell">
      <Topbar meta={title} onHome={() => onNavigate('/')} />
      <main className="account-page account-page--overview" id="main-content">
        <section className="account-overview-card">
          <BackButton label="返回" onClick={() => onNavigate('/account')} />
          <p className="eyebrow">ANSWER MYSTERY / {title}</p>
          <h1>{title}</h1>
          <OperatorLine policy={policy} />
          {screen === 'privacy' ? (
            <>
              <h2>我们处理哪些数据</h2>
              <p>
                为完成测试、保存历史与展示阶段档案，系统会处理游客标识、账号标识、答题记录、结果快照和必要的安全日志。密码、恢复密钥和会话令牌不会进入分析事件。
              </p>
              <h2>你的选择</h2>
              <p>
                基础免费测试不要求通讯录、定位、相册或麦克风权限。登录后可在账号页导出账号资料、探索记录、分析事件及商业记录的安全副本；密码验证值、恢复验证值、会话令牌和内部安全密钥不会导出。
              </p>
              <h2>注销、备份与必要保留</h2>
              <p>
                我们按照测试、保存历史与安全维护的实际用途和配置周期处理数据。游客会话和未保存身份的配置窗口为30天，未完成测试为7天；已完成游客记录的90天窗口用于访问与到期管理，不代表所有相关记录到期后立即从数据库物理删除。确有安全或审计需要的最小记录只在必要范围内保留。
              </p>
              <p>
                注销会从活动系统删除个人测试与档案数据，撤销凭据和全部会话，并去除身份关联。已经进入隔离备份的数据不会被即时改写，相关副本按照实际备份轮换与到期机制处理。因安全、审计、故障恢复或适用要求确有必要保留的最小记录，仅在必要范围内保留并限制用途。
              </p>
              <h2>必要的会话与浏览器存储</h2>
              <p>
                我们使用必要的游客与Web登录会话Cookie，以及用于保存过程衔接的浏览器会话存储，维持登录状态、游客体验、安全控制与必要的会话恢复。退出登录或注销时，相关登录会话会按实际功能失效。
              </p>
              <h2>基础设施与第三方服务</h2>
              <p>
                服务使用云主机、数据库和备份存储等基础设施承载运行、数据保存与故障恢复；联系支持使用电子邮件服务。相关服务处理完成这些用途或处理来信所需的信息。
              </p>
              <h2>未成年人使用提示</h2>
              <p>未成年人请在监护人指导下使用服务，并避免提供不必要的个人资料。</p>
              <h2>安全与人工请求</h2>
              <p>
                服务采用会话Cookie安全控制、访问控制和最小权限等措施；密码、恢复密钥、会话令牌与内部安全密钥不会向用户导出。我们不会通过客服邮件索取密码、恢复密钥或会话令牌。
              </p>
              <p>
                请优先使用已登录账号提供的导出与注销功能。需要人工处理隐私或删除请求时，我们会先进行合理身份核验；核验完成前不会交付账号数据或删除账号。处理完成后会说明结果。安全问题由项目经营者接办，来信请尽量只提供必要的问题描述。
              </p>
              <button onClick={() => onNavigate('/account')} type="button">
                管理账号与数据
              </button>
            </>
          ) : null}
          {screen === 'terms' ? (
            <>
              <h2>服务说明</h2>
              <p>
                答案秘境提供互动测试与个人探索记录，不构成医疗、心理诊断或治疗建议。免费首发不包含提现、分佣或付费订阅承诺。
              </p>
              <h2>账号责任</h2>
              <p>
                请妥善保管密码与恢复密钥。恢复密钥只显示一次；如果两者同时丢失，免费首发阶段无法自动找回账号。
              </p>
              <h2>数据与注销</h2>
              <p>
                账号页提供数据导出和注销入口。活动系统删除、会话撤销、去标识化、备份到期和必要保留是不同处理步骤，具体处理规则见隐私政策。
              </p>
              <h2>服务暂停与终止</h2>
              <p>
                因安全风险、故障维护或服务调整，部分服务可能暂停或终止。我们会在可行范围内说明相关情况；账号数据仍按隐私政策所述规则处理。
              </p>
              <h2>投诉与争议联系</h2>
              <p>
                对服务或数据处理有疑问、投诉或争议，请通过下方联系支持入口或同一客服邮箱说明情况，由项目经营者接办。
              </p>
            </>
          ) : null}
          {screen === 'support' ? (
            <>
              <h2>需要帮助？</h2>
              {policy.supportEmail ? (
                <p>
                  请发送邮件至 <a href={`mailto:${policy.supportEmail}`}>{policy.supportEmail}</a>
                  。请勿在邮件中发送密码、恢复密钥或会话令牌。
                </p>
              ) : (
                <p role="status">支持联系方式尚未完成上线配置；生产环境会拒绝以此状态启动。</p>
              )}
            </>
          ) : null}
          {screen !== 'support' ? (
            <>
              <h2>联系支持</h2>
              {policy.supportEmail ? (
                <p>
                  客服邮箱：<a href={'mailto:' + policy.supportEmail}>{policy.supportEmail}</a>
                  。请勿发送密码、恢复密钥或会话令牌。
                </p>
              ) : null}
              <button onClick={() => onNavigate('/support')} type="button">
                联系支持
              </button>
            </>
          ) : null}
        </section>
      </main>
    </div>
  );
}
