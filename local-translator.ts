import { TranslationRequest, TranslationResponse } from './translator';

/**
 * 本地模型翻译器
 * 支持Ollama等本地模型服务
 */
export class LocalTranslator {
    private baseUrl: string;
    private modelName: string;
    private apiKey: string;

    constructor(baseUrl: string, modelName: string, apiKey: string = '') {
        this.baseUrl = baseUrl.replace(/\/$/, ''); // 移除末尾斜杠
        this.modelName = modelName;
        this.apiKey = apiKey;
    }

    /**
     * 检查本地模型是否可用
     */
    async isAvailable(): Promise<boolean> {
        try {
            const headers: Record<string, string> = {};
            if (this.apiKey) {
                headers['Authorization'] = `Bearer ${this.apiKey}`;
            }
            
            const response = await fetch(`${this.baseUrl}/v1/models`, {
                headers
            });
            if (!response.ok) return false;
            
            const data = await response.json();
            const models = data.data || [];
            return models.some((model: any) => model.id === this.modelName || model.id.includes(this.modelName));
        } catch (error) {
            console.error('Local model availability check failed:', error);
            return false;
        }
    }

    /**
     * 代码分析功能 - 使用思考过程
     */
    async analyzeCode(code: string, task: string = '分析并优化这段代码'): Promise<string> {
        try {
            console.log('LocalTranslator: Analyzing code with thinking enabled');
            
            const messages = [
                {
                    role: "user",
                    content: `${task}：

\`\`\`
${code}
\`\`\`

请详细分析这段代码，包括：
1. 代码功能和逻辑
2. 潜在问题和改进建议
3. 优化方案
4. 如果需要删除多余代码，请给出精简版本`
                }
            ];
            
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
            };
            
            if (this.apiKey) {
                headers['Authorization'] = `Bearer ${this.apiKey}`;
            }
            
            const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    model: this.modelName,
                    messages: messages,
                    temperature: 0.3,
                    top_p: 0.9,
                    max_tokens: 2000,
                    stream: false,
                    extra_body: {
                        "chat_template_kwargs": {"enable_thinking": true}  // 启用思考过程
                    }
                })
            });

            if (!response.ok) {
                throw new Error(`Code analysis request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            const analysisResult = data.choices?.[0]?.message?.content?.trim() || '';
            
            console.log('LocalTranslator: Code analysis completed');
            return analysisResult;

        } catch (error) {
            console.error('LocalTranslator: Code analysis failed:', error);
            throw new Error(`代码分析失败: ${error.message}`);
        }
    }

    /**
     * 翻译文本
     */
    async translate(request: TranslationRequest): Promise<TranslationResponse> {
        try {
            console.log('LocalTranslator: Translating with local model:', this.modelName);
            
            // 构建聊天消息
            const messages = this.buildChatMessages(request);
            
            // 构建请求头
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
            };
            
            // 如果有API密钥，添加到请求头
            if (this.apiKey) {
                headers['Authorization'] = `Bearer ${this.apiKey}`;
            }
            
            const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    model: this.modelName,
                    messages: messages,
                    temperature: 0.1,
                    top_p: 0.8,
                    max_tokens: 200,
                    stream: false,
                    extra_body: {
                        "chat_template_kwargs": {"enable_thinking": false}
                    }
                })
            });

            if (!response.ok) {
                throw new Error(`Local model request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            let translatedText = data.choices?.[0]?.message?.content?.trim() || '';
            
            console.log('LocalTranslator: Raw response:', translatedText);
            
            // 简单清理（现在应该不需要复杂过滤了）
            translatedText = translatedText.replace(/<think>[\s\S]*?<\/think>/g, '');
            translatedText = translatedText.trim();

            console.log('LocalTranslator: Translation completed:', translatedText);

            return {
                translatedText,
                sourceLanguage: request.sourceLanguage,
                targetLanguage: request.targetLanguage
            };

        } catch (error) {
            console.error('LocalTranslator: Translation failed:', error);
            throw new Error(`本地模型翻译失败: ${error.message}`);
        }
    }

    /**
     * 构建聊天消息
     */
    private buildChatMessages(request: TranslationRequest): Array<{role: string, content: string}> {
        const { text, sourceLanguage, targetLanguage } = request;
        
        let userPrompt: string;
        
        // 根据不同的语言组合构建简洁的提示词
        if (sourceLanguage === 'Chinese' && targetLanguage === 'English') {
            // 中译英
            userPrompt = `翻译成英文：${text}`;
        } else if (sourceLanguage === 'English' && targetLanguage === 'Chinese') {
            // 英译中
            userPrompt = `翻译成中文：${text}`;
        } else if (sourceLanguage === 'Chinese' && targetLanguage === 'Chinese') {
            // 中文补全或改写
            userPrompt = `补全或改写：${text}`;
        } else {
            // 通用翻译
            userPrompt = `翻译：${text}`;
        }
        
        return [
            { role: "user", content: userPrompt }
        ];
    }

    /**
     * 更新模型配置
     */
    updateConfig(baseUrl: string, modelName: string, apiKey: string = '') {
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.modelName = modelName;
        this.apiKey = apiKey;
    }

    /**
     * 检查配置是否完整
     */
    isConfigured(): boolean {
        return Boolean(this.baseUrl && this.modelName);
        // 注意：API密钥是可选的，所以不在必需检查中
    }

    /**
     * 获取模型信息
     */
    async getModelInfo(): Promise<any> {
        try {
            const headers: Record<string, string> = {};
            if (this.apiKey) {
                headers['Authorization'] = `Bearer ${this.apiKey}`;
            }
            
            const response = await fetch(`${this.baseUrl}/v1/models`, {
                headers
            });

            if (!response.ok) {
                throw new Error(`Failed to get model info: ${response.status}`);
            }

            const data = await response.json();
            const models = data.data || [];
            const modelInfo = models.find((model: any) => 
                model.id === this.modelName || model.id.includes(this.modelName)
            );

            return modelInfo || { id: this.modelName, object: 'model' };
        } catch (error) {
            console.error('Failed to get model info:', error);
            return null;
        }
    }

    /**
     * 列出可用模型
     */
    async listModels(): Promise<string[]> {
        try {
            const headers: Record<string, string> = {};
            if (this.apiKey) {
                headers['Authorization'] = `Bearer ${this.apiKey}`;
            }
            
            const response = await fetch(`${this.baseUrl}/v1/models`, {
                headers
            });
            if (!response.ok) return [];
            
            const data = await response.json();
            const models = data.data || [];
            return models.map((model: any) => model.id);
        } catch (error) {
            console.error('Failed to list models:', error);
            return [];
        }
    }
}
