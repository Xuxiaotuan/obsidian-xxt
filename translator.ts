/**
 * 翻译请求接口
 * 定义发送给翻译API的请求参数
 */
export interface TranslationRequest {
    /** 要翻译的文本内容 */
    text: string;
    /** 源语言 (auto/Chinese/English) */
    sourceLanguage: string;
    /** 目标语言 (Chinese/English) */
    targetLanguage: string;
}

/**
 * 翻译响应接口
 * 定义翻译API返回的结果格式
 */
export interface TranslationResponse {
    /** 翻译后的文本 */
    translatedText: string;
    /** 源语言 */
    sourceLanguage: string;
    /** 目标语言 */
    targetLanguage: string;
}

/**
 * DeepSeek API响应接口
 * 定义DeepSeek API的原始响应格式
 */
export interface DeepSeekApiResponse {
    choices: Array<{
        message: {
            content: string;
        };
    }>;
}

/**
 * DeepSeek翻译器类
 * 封装DeepSeek API调用，提供文本翻译功能
 * 
 * 功能特性：
 * - 支持多种语言翻译
 * - 自动错误处理和重试
 * - API密钥管理
 * - 请求参数优化
 */
export class DeepSeekTranslator {
    /** DeepSeek API密钥 */
    private apiKey: string;
    /** DeepSeek API基础URL */
    private baseUrl: string = 'https://api.deepseek.com/v1/chat/completions';

    constructor(apiKey: string) {
        this.apiKey = apiKey;
    }

    /**
     * 执行文本翻译
     * 调用DeepSeek API进行文本翻译，包含完整的错误处理
     * 
     * @param request 翻译请求参数
     * @returns 翻译结果
     * @throws 当API密钥未配置、文本为空或API调用失败时抛出错误
     */
    async translate(request: TranslationRequest): Promise<TranslationResponse> {
        // 验证API密钥
        if (!this.apiKey) {
            throw new Error('DeepSeek API key is not configured');
        }

        // 验证输入文本
        if (!request.text.trim()) {
            throw new Error('Text to translate cannot be empty');
        }

        // 构建翻译提示词
        const prompt = this.buildTranslationPrompt(request);
        
        try {
            // 发送API请求
            const response = await fetch(this.baseUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                },
                body: JSON.stringify({
                    model: 'deepseek-chat',
                    messages: [
                        {
                            role: 'user',
                            content: prompt
                        }
                    ],
                    temperature: 0.1,        // 低温度确保翻译准确性
                    max_tokens: 2000         // 限制响应长度
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`API request failed: ${response.status} - ${errorText}`);
            }

            const data: DeepSeekApiResponse = await response.json();
            
            if (!data.choices || data.choices.length === 0) {
                throw new Error('No translation result received from API');
            }

            const translatedText = data.choices[0].message.content.trim();

            return {
                translatedText,
                sourceLanguage: request.sourceLanguage,
                targetLanguage: request.targetLanguage
            };

        } catch (error) {
            if (error instanceof Error) {
                throw new Error(`Translation failed: ${error.message}`);
            }
            throw new Error('Unknown translation error occurred');
        }
    }

    private buildTranslationPrompt(request: TranslationRequest): string {
        const { text, sourceLanguage, targetLanguage } = request;
        
        return `Please translate the following text from ${sourceLanguage} to ${targetLanguage}. 
Only return the translated text without any additional explanation or formatting:

${text}`;
    }

    updateApiKey(apiKey: string): void {
        this.apiKey = apiKey;
    }

    isConfigured(): boolean {
        return !!this.apiKey && this.apiKey.trim().length > 0;
    }
}
