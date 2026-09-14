import { useState } from 'react';
import { Button, ScrollView, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { userMessageFor } from '../../../lib/errors';
import { getMiniappApi, miniappEnvironment } from '../../../services/api';

export default function AccountPage() {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');

  const clearLocalReviewData = async () => {
    if (working) return;
    const confirmation = await Taro.showModal({
      title: '清除本机记录？',
      content: '只会删除当前设备里的本地审查记录，不会注销任何正式账号。清除后无法恢复。',
      confirmText: '清除',
      confirmColor: '#8f3f32',
    });
    if (!confirmation.confirm) return;
    setWorking(true);
    try {
      await getMiniappApi().clearLocalReviewData();
      setMessage('当前设备里的本地审查记录已清除。');
      await Taro.showToast({ title: '本机记录已清除', icon: 'success' });
    } catch (error) {
      setMessage(userMessageFor(error, 'identity'));
    } finally {
      setWorking(false);
    }
  };

  const deleteAccount = async () => {
    if (working) return;
    const status = await getMiniappApi().getAccountStatus();
    if (!status.connected) {
      setMessage('当前是访客记录，还没有可注销的正式账号。');
      return;
    }
    const first = await Taro.showModal({
      title: '申请注销账号？',
      content: '账号、微信关联和已保存的探索历史将被删除或去标识，完成后不能恢复。',
      confirmText: '继续',
      confirmColor: '#8f3f32',
    });
    if (!first.confirm) return;
    const second = await Taro.showModal({
      title: '最后确认',
      content: '再次确认：这是注销正式账号，不是退出登录，也不是只清除本机记录。',
      confirmText: '注销',
      confirmColor: '#8f3f32',
    });
    if (!second.confirm) return;
    setWorking(true);
    try {
      await getMiniappApi().deleteAccount();
      setMessage('账号已注销。以后再次连接微信时，会从一个全新的账号开始。');
      await Taro.showModal({
        title: '账号已注销',
        content: '旧账号已失效。以后再次连接微信时，不会恢复原来的探索历史。',
        showCancel: false,
        confirmText: '知道了',
      });
      await Taro.switchTab({ url: '/pages/mine/index' });
    } catch (error) {
      setMessage(userMessageFor(error, 'identity'));
    } finally {
      setWorking(false);
    }
  };

  const exportData = async () => {
    if (working) return;
    setWorking(true);
    try {
      const document = await getMiniappApi().exportMyData();
      const userDataPath = Taro.env.USER_DATA_PATH;
      if (!userDataPath || typeof Taro.shareFileMessage !== 'function') {
        throw new Error('当前微信版本暂不支持安全导出文件');
      }
      const filePath = `${userDataPath}/answer-mystery-data.json`;
      const fileSystem = Taro.getFileSystemManager();
      fileSystem.writeFileSync(filePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
      try {
        await Taro.shareFileMessage({
          filePath,
          fileName: `answer-mystery-data-${document.generatedAt.slice(0, 10)}.json`,
        });
      } finally {
        try {
          fileSystem.unlinkSync(filePath);
        } catch {
          // The next export overwrites the same bounded sandbox path if cleanup is interrupted.
        }
      }
      setMessage('你的数据已整理为 JSON 文件。请只发送到你信任的位置保存。');
    } catch (error) {
      setMessage(userMessageFor(error, 'identity'));
    } finally {
      setWorking(false);
    }
  };

  const localReview = miniappEnvironment === 'LOCAL_REVIEW';
  return (
    <ScrollView className="page page--account" scrollY enhanced showScrollbar={false}>
      <View className="safe-shell">
        <View className="page-intro account-intro">
          <Text className="eyebrow">账号与数据</Text>
          <Text className="section-title">
            {localReview ? '管理这台设备的审查记录' : '谨慎管理你的账号'}
          </Text>
          <Text className="lead">
            {localReview
              ? '本地审查模式没有正式账号。这里的清除操作只影响当前设备。'
              : '注销账号是不可逆操作；退出登录、解绑微信和清除本机记录都不是同一件事。'}
          </Text>
        </View>

        <View className="account-card">
          <Text className="account-card__title">四种操作，含义不同</Text>
          <Text className="muted">退出登录：只结束当前设备上的登录。</Text>
          <Text className="muted">解绑微信：当前没有其他登录方式，因此暂不单独提供。</Text>
          <Text className="muted">注销账号：删除或去标识账号关联的数据，并让所有登录失效。</Text>
          <Text className="muted">清除本机记录：只清理当前设备里的本地审查数据。</Text>
        </View>

        {!localReview ? (
          <View className="account-card">
            <Text className="account-card__title">导出我的数据</Text>
            <Text className="muted">
              只会整理当前登录账号的数据，不包含登录凭据、微信标识或其他人的资料。
            </Text>
            <Button
              className={`button button--secondary${working ? ' control--disabled' : ''}`}
              disabled={working}
              onClick={() => void exportData()}
            >
              {working ? '正在整理…' : '导出我的数据'}
            </Button>
          </View>
        ) : null}

        <View className="account-card account-card--danger">
          <Text className="account-card__title">
            {localReview ? '清除本机审查记录' : '注销账号'}
          </Text>
          <Text className="muted">
            {localReview
              ? '会清除这台设备里的答题进度和本地结果，不会影响任何正式账号。'
              : '会让当前和其他设备上的登录失效，并清理账号关联的探索历史。备份中的残留可能在受控保留窗口内短暂存在。'}
          </Text>
          <Button
            className={`button button--danger${working ? ' control--disabled' : ''}`}
            disabled={working}
            onClick={() => void (localReview ? clearLocalReviewData() : deleteAccount())}
          >
            {working ? '正在处理…' : localReview ? '清除本机审查记录' : '申请注销账号'}
          </Button>
          {message ? <Text className="action-message">{message}</Text> : null}
        </View>
      </View>
    </ScrollView>
  );
}
