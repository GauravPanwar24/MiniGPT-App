
import threading
from contextlib import nullcontext
from pathlib import Path

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

from app.config import (
    MODEL_NAME,
    V7_ADAPTER_PATH,
    V71_ADAPTER_PATH,
)


class MiniGPTService:

    def __init__(self):
        self.device = torch.device(
            "cuda" if torch.cuda.is_available() else "cpu"
        )

        self.lock = threading.Lock()
        self.tokenizer = None
        self.model = None
        self.loaded_adapters = {}

        self.load_model()

    def load_model(self):
        print(f"Loading base model: {MODEL_NAME}")
        print(f"Using device: {self.device}")

        self.tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

        if self.tokenizer.pad_token is None:
            self.tokenizer.pad_token = self.tokenizer.eos_token

        self.tokenizer.padding_side = "left"

        dtype = (
            torch.float16
            if self.device.type == "cuda"
            else torch.float32
        )

        self.model = AutoModelForCausalLM.from_pretrained(
            MODEL_NAME,
            torch_dtype=dtype,
        )

        self.model.to(self.device)
        self.model.eval()

        print("Base model loaded successfully.")

        adapter_paths = {
            "v7": Path(V7_ADAPTER_PATH),
            "v7_1": Path(V71_ADAPTER_PATH),
        }

        for adapter_name, adapter_path in adapter_paths.items():

            if not adapter_path.exists():
                print(f"Adapter not found: {adapter_path}")
                continue

            if not (
                    adapter_path / "adapter_config.json"
            ).exists():
                print(f"Invalid adapter folder: {adapter_path}")
                continue

            if not self.loaded_adapters:
                self.model = PeftModel.from_pretrained(
                    self.model,
                    str(adapter_path),
                    adapter_name=adapter_name,
                )
            else:
                self.model.load_adapter(
                    str(adapter_path),
                    adapter_name=adapter_name,
                )

            self.loaded_adapters[adapter_name] = True
            print(f"Loaded adapter: {adapter_name}")

        self.model.eval()
        print("MiniGPT model service is ready.")

    def generate(
            self,
            messages,
            model_name="base",
            max_new_tokens=256,
            temperature=0.7,
    ):

        if model_name not in ("base", "v7", "v7_1"):
            raise ValueError("Invalid model selection.")

        if (
                model_name != "base"
                and model_name not in self.loaded_adapters
        ):
            raise ValueError(
                f"Adapter {model_name} is not available."
            )

        conversation = [
            {
                "role": message.role,
                "content": message.content,
            }
            for message in messages
        ]

        prompt = self.tokenizer.apply_chat_template(
            conversation,
            tokenize=False,
            add_generation_prompt=True,
        )

        inputs = self.tokenizer(
            prompt,
            return_tensors="pt",
        ).to(self.device)

        with self.lock:

            if model_name == "base" and self.loaded_adapters:
                adapter_context = self.model.disable_adapter()
            elif model_name in self.loaded_adapters:
                self.model.set_adapter(model_name)
                adapter_context = nullcontext()
            else:
                adapter_context = nullcontext()

            with adapter_context:
                with torch.inference_mode():

                    generation_args = {
                        "max_new_tokens": max_new_tokens,
                        "pad_token_id": self.tokenizer.pad_token_id,
                        "eos_token_id": self.tokenizer.eos_token_id,
                        "do_sample": True,
                        "temperature": temperature,
                        "top_p": 0.9,
                        "top_k": 50,
                        "repetition_penalty": 1.1,
                    }

                    output = self.model.generate(
                        **inputs,
                        **generation_args,
                    )

        input_length = inputs["input_ids"].shape[1]

        generated_tokens = output[0][input_length:]

        reply = self.tokenizer.decode(
            generated_tokens,
            skip_special_tokens=True,
        ).strip()

        return reply
