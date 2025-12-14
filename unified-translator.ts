import { DeepSeekTranslator, TranslationRequest, TranslationResponse } from './translator';
import { LocalTranslator } from './local-translator';
import { ITranslator } from './translator-interface';

/**
 * 统一翻译器管理器
 * 支持DeepSeek API和本地模型的切换
 */
export class UnifiedTranslator implements ITranslator {
    private deepseekTranslator: DeepSeekTranslator;
    private localTranslator: LocalTranslator;
    private currentMode: 'deepseek' | 'local-qwen';

    constructor() {
        this.deepseekTranslator = new DeepSeekTranslator('');
        this.localTranslator = new LocalTranslator('http://10.0.23.117:8180', 'qwen:14b', '');
        this.currentMode = 'deepseek';
    }

    /**
     * 设置DeepSeek配置
     */
    setDeepSeekConfig(apiKey: string) {
        this.deepseekTranslator.updateApiKey(apiKey);
    }

    /**
     * 设置本地模型配置
     */
    setLocalConfig(baseUrl: string, modelName: string, apiKey: string = '') {
        this.localTranslator.updateConfig(baseUrl, modelName, apiKey);
    }

    /**
     * 切换翻译模式
     */
    setMode(mode: 'deepseek' | 'local-qwen') {
        this.currentMode = mode;
        console.log('UnifiedTranslator: Switched to mode:', mode);
    }

    /**
     * 翻译文本
     */
    async translate(request: TranslationRequest): Promise<TranslationResponse> {
        console.log('UnifiedTranslator: Translating with mode:', this.currentMode);
        
        try {
            if (this.currentMode === 'deepseek') {
                if (!this.deepseekTranslator.isConfigured()) {
                    throw new Error('DeepSeek API密钥未配置');
                }
                return await this.deepseekTranslator.translate(request);
            } else {
                if (!this.localTranslator.isConfigured()) {
                    throw new Error('本地模型配置不完整');
                }
                
                // 检查本地模型是否可用
                const isAvailable = await this.localTranslator.isAvailable();
                if (!isAvailable) {
                    throw new Error('本地模型不可用，请检查Ollama服务是否运行');
                }
                
                return await this.localTranslator.translate(request);
            }
        } catch (error) {
            console.error('UnifiedTranslator: Translation failed:', error);
            
            // 如果当前模式失败，尝试切换到备用模式
            if (this.currentMode === 'local-qwen' && this.deepseekTranslator.isConfigured()) {
                console.log('UnifiedTranslator: Falling back to DeepSeek');
                return await this.deepseekTranslator.translate(request);
            } else if (this.currentMode === 'deepseek' && this.localTranslator.isConfigured()) {
                console.log('UnifiedTranslator: Falling back to local model');
                const isAvailable = await this.localTranslator.isAvailable();
                if (isAvailable) {
                    return await this.localTranslator.translate(request);
                }
            }
            
            throw error;
        }
    }

    /**
     * 检查当前配置是否可用
     */
    isConfigured(): boolean {
        if (this.currentMode === 'deepseek') {
            return this.deepseekTranslator.isConfigured();
        } else {
            return this.localTranslator.isConfigured();
        }
    }

    /**
     * 获取当前模式
     */
    getCurrentMode(): 'deepseek' | 'local-qwen' {
        return this.currentMode;
    }

    /**
     * 测试连接
     */
    async testConnection(): Promise<{ success: boolean; message: string; mode: string }> {
        try {
            if (this.currentMode === 'deepseek') {
                if (!this.deepseekTranslator.isConfigured()) {
                    return { success: false, message: 'DeepSeek API密钥未配置', mode: 'deepseek' };
                }
                
                // 测试DeepSeek连接
                const testRequest: TranslationRequest = {
                    text: '测试',
                    sourceLanguage: 'Chinese',
                    targetLanguage: 'English'
                };
                
                await this.deepseekTranslator.translate(testRequest);
                return { success: true, message: 'DeepSeek API连接正常', mode: 'deepseek' };
                
            } else {
                if (!this.localTranslator.isConfigured()) {
                    return { success: false, message: '本地模型配置不完整', mode: 'local-qwen' };
                }
                
                // 测试本地模型连接
                const isAvailable = await this.localTranslator.isAvailable();
                if (!isAvailable) {
                    return { success: false, message: '本地模型不可用，请检查Ollama服务', mode: 'local-qwen' };
                }
                
                const testRequest: TranslationRequest = {
                    text: '测试',
                    sourceLanguage: 'Chinese',
                    targetLanguage: 'Chinese'
                };
                
                await this.localTranslator.translate(testRequest);
                return { success: true, message: '本地模型连接正常', mode: 'local-qwen' };
            }
        } catch (error) {
            return { 
                success: false, 
                message: `连接测试失败: ${error.message}`, 
                mode: this.currentMode 
            };
        }
    }

    /**
     * 获取可用的本地模型列表
     */
    async getAvailableLocalModels(): Promise<string[]> {
        try {
            return await this.localTranslator.listModels();
        } catch (error) {
            console.error('Failed to get local models:', error);
            return [];
        }
    }

    /**
     * 获取当前模型信息
     */
    async getCurrentModelInfo(): Promise<any> {
        if (this.currentMode === 'local-qwen') {
            return await this.localTranslator.getModelInfo();
        } else {
            return { mode: 'deepseek', configured: this.deepseekTranslator.isConfigured() };
        }
    }

    /**
     * 代码分析功能 - 使用本地Qwen的思考能力
     */
    async analyzeCode(code: string, task: string = '分析并优化这段代码'): Promise<string> {
        if (!this.localTranslator.isConfigured()) {
            throw new Error('本地模型配置不完整');
        }
        
        const isAvailable = await this.localTranslator.isAvailable();
        if (!isAvailable) {
            throw new Error('本地模型不可用，请检查服务是否运行');
        }
        
        return await this.localTranslator.analyzeCode(code, task);
    }

    /**
     * 更新API密钥（兼容旧接口）
     */
    updateApiKey(apiKey: string) {
        this.setDeepSeekConfig(apiKey);
    }
}
