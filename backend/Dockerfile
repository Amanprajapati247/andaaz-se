FROM public.ecr.aws/lambda/python:3.13

RUN dnf install -y ffmpeg-free && dnf clean all

COPY requirements.txt ${LAMBDA_TASK_ROOT}/requirements.txt
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt

COPY app ${LAMBDA_TASK_ROOT}/app
COPY samples ${LAMBDA_TASK_ROOT}/samples

CMD ["app.lambda_handlers.analyze_recipe_handler"]
