import os

os.environ["OMP_NUM_THREADS"] = "1"
os.environ["OPENBLAS_NUM_THREADS"] = "1"
import kokoro_onnx as ko, onnxruntime as rt, numpy as np, soundfile as sf


def session(path):
    op = rt.SessionOptions()
    op.intra_op_num_threads = 2
    op.inter_op_num_threads = 1
    return rt.InferenceSession(
        path, sess_options=op, providers=["CPUExecutionProvider"]
    )


ko.create_session = session
k = ko.Kokoro("kokoro-v1.0.onnx", "voices-v1.0.bin")
