import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button, Result } from 'antd'
import i18n from '../i18n'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught UI error:', error, info)
  }

  private handleReset = () => {
    this.setState({ error: null })
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Result
            status="error"
            title={i18n.t('common.errorTitle')}
            subTitle={this.state.error.message}
            extra={[
              <Button key="retry" type="primary" onClick={this.handleReset}>
                {i18n.t('common.retry')}
              </Button>,
              <Button key="home" onClick={() => window.location.assign('/')}>
                {i18n.t('common.backHome')}
              </Button>,
            ]}
          />
        </div>
      )
    }
    return this.props.children
  }
}
