import json
import os
import time
import boto3

REGION = os.environ.get("AWS_REGION", "ap-south-1")
ROLE_NAME = "dlc-apigw-ddb-role"
API_NAME = "dlc-ddb-api"

ddb = boto3.client("dynamodb", region_name=REGION)
iam = boto3.client("iam", region_name=REGION)
apigw = boto3.client("apigateway", region_name=REGION)
sts = boto3.client("sts", region_name=REGION)

COLLECTIONS = [
    ("jobs", "lemon_jobs"),
    ("workers", "lemon_workers"),
    ("posters", "lemon_posters"),
    ("referrals", "lemon_referrals"),
    ("disputes", "lemon_disputes"),
    ("deletion-requests", "lemon_deletion_requests"),
]


def ensure_table(table_name: str) -> None:
    try:
        desc = ddb.describe_table(TableName=table_name)
        print(f"[OK] Table {table_name}: {desc['Table']['TableStatus']}")
        return
    except ddb.exceptions.ResourceNotFoundException:
        pass

    ddb.create_table(
        TableName=table_name,
        KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    print(f"[WAIT] Waiting for table {table_name} to become ACTIVE...")
    waiter = ddb.get_waiter("table_exists")
    waiter.wait(TableName=table_name)
    print(f"[OK] Created table {table_name}")


def ensure_role(account_id: str) -> str:
    trust_policy = json.dumps({
        "Version": "2012-10-17",
        "Statement": [{
            "Effect": "Allow",
            "Principal": {"Service": "apigateway.amazonaws.com"},
            "Action": "sts:AssumeRole",
        }],
    })
    try:
        role = iam.get_role(RoleName=ROLE_NAME)["Role"]
        iam.update_assume_role_policy(RoleName=ROLE_NAME, PolicyDocument=trust_policy)
        role_arn = role["Arn"]
        print(f"[OK] Existing role {ROLE_NAME}")
    except iam.exceptions.NoSuchEntityException:
        role = iam.create_role(
            RoleName=ROLE_NAME,
            AssumeRolePolicyDocument=trust_policy,
            Description="Least-privilege role for Digital Labour Naka API Gateway -> DynamoDB",
        )["Role"]
        role_arn = role["Arn"]
        print(f"[WAIT] Created role {ROLE_NAME}, propagating IAM (10s)...")
        time.sleep(10)

    policy_doc = json.dumps({
        "Version": "2012-10-17",
        "Statement": [{
            "Effect": "Allow",
            "Action": [
                "dynamodb:Scan",
                "dynamodb:PutItem",
                "dynamodb:GetItem",
                "dynamodb:UpdateItem",
            ],
            "Resource": f"arn:aws:dynamodb:{REGION}:{account_id}:table/lemon_*",
        }],
    })
    iam.put_role_policy(
        RoleName=ROLE_NAME,
        PolicyName="dlc-lemon-ddb-least-privilege",
        PolicyDocument=policy_doc,
    )
    print("[OK] Attached least-privilege DynamoDB policy scoped to lemon_* tables")
    return role_arn


def add_cors_options(rest_api_id: str, resource_id: str) -> None:
    try:
        apigw.put_method(restApiId=rest_api_id, resourceId=resource_id, httpMethod="OPTIONS", authorizationType="NONE")
    except Exception:
        pass
    apigw.put_integration(
        restApiId=rest_api_id,
        resourceId=resource_id,
        httpMethod="OPTIONS",
        type="MOCK",
        requestTemplates={"application/json": '{"statusCode": 200}'},
    )
    try:
        apigw.put_method_response(
            restApiId=rest_api_id,
            resourceId=resource_id,
            httpMethod="OPTIONS",
            statusCode="200",
            responseParameters={
                "method.response.header.Access-Control-Allow-Headers": True,
                "method.response.header.Access-Control-Allow-Methods": True,
                "method.response.header.Access-Control-Allow-Origin": True,
            },
        )
    except Exception:
        pass
    apigw.put_integration_response(
        restApiId=rest_api_id,
        resourceId=resource_id,
        httpMethod="OPTIONS",
        statusCode="200",
        responseParameters={
            "method.response.header.Access-Control-Allow-Headers": "'Content-Type,Authorization'",
            "method.response.header.Access-Control-Allow-Methods": "'GET,POST,OPTIONS'",
            "method.response.header.Access-Control-Allow-Origin": "'*'",
        },
    )


def add_collection_methods(rest_api_id: str, resource_id: str, role_arn: str, table_name: str) -> None:
    add_cors_options(rest_api_id, resource_id)

    # GET -> Scan
    try:
        apigw.put_method(restApiId=rest_api_id, resourceId=resource_id, httpMethod="GET", authorizationType="NONE")
    except Exception:
        pass
    apigw.put_integration(
        restApiId=rest_api_id,
        resourceId=resource_id,
        httpMethod="GET",
        type="AWS",
        integrationHttpMethod="POST",
        uri=f"arn:aws:apigateway:{REGION}:dynamodb:action/Scan",
        credentials=role_arn,
        requestTemplates={"application/json": json.dumps({"TableName": table_name})},
    )
    try:
        apigw.put_method_response(
            restApiId=rest_api_id, resourceId=resource_id, httpMethod="GET", statusCode="200",
            responseParameters={"method.response.header.Access-Control-Allow-Origin": True},
        )
    except Exception:
        pass
    apigw.put_integration_response(
        restApiId=rest_api_id, resourceId=resource_id, httpMethod="GET", statusCode="200",
        responseParameters={"method.response.header.Access-Control-Allow-Origin": "'*'"},
    )

    # POST -> PutItem
    try:
        apigw.put_method(restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", authorizationType="NONE")
    except Exception:
        pass
    req_tpl = (
        "{\n"
        f'  "TableName": "{table_name}",\n'
        '  "Item": {\n'
        '    "id": { "S": "$input.path(\'$.id\')" },\n'
        '    "payload": { "S": "$util.escapeJavaScript($input.body)" },\n'
        '    "updatedAt": { "S": "$context.requestTime" }\n'
        "  }\n"
        "}"
    )
    apigw.put_integration(
        restApiId=rest_api_id,
        resourceId=resource_id,
        httpMethod="POST",
        type="AWS",
        integrationHttpMethod="POST",
        uri=f"arn:aws:apigateway:{REGION}:dynamodb:action/PutItem",
        credentials=role_arn,
        requestTemplates={"application/json": req_tpl},
    )
    try:
        apigw.put_method_response(
            restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", statusCode="200",
            responseParameters={"method.response.header.Access-Control-Allow-Origin": True},
        )
    except Exception:
        pass
    apigw.put_integration_response(
        restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", statusCode="200",
        responseParameters={"method.response.header.Access-Control-Allow-Origin": "'*'"},
        responseTemplates={"application/json": '{"ok": true}'},
    )


def add_admin_login(rest_api_id: str, resource_id: str, role_arn: str) -> None:
    add_cors_options(rest_api_id, resource_id)
    try:
        apigw.put_method(restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", authorizationType="NONE")
    except Exception:
        pass
    req_tpl = (
        "{\n"
        '  "TableName": "lemon_admin_auth",\n'
        '  "Key": {\n'
        '    "id": { "S": "$input.path(\'$.phone\')#$input.path(\'$.password\')" }\n'
        "  }\n"
        "}"
    )
    resp_tpl = (
        "#set($foundId = $input.path('$.Item.id.S'))\n"
        '#if($foundId != "")\n'
        '{"ok": true, "role": "admin"}\n'
        "#else\n"
        "#set($context.responseOverride.status = 401)\n"
        '{"ok": false, "error": "Invalid credentials"}\n'
        "#end"
    )
    apigw.put_integration(
        restApiId=rest_api_id,
        resourceId=resource_id,
        httpMethod="POST",
        type="AWS",
        integrationHttpMethod="POST",
        uri=f"arn:aws:apigateway:{REGION}:dynamodb:action/GetItem",
        credentials=role_arn,
        requestTemplates={"application/json": req_tpl},
    )
    try:
        apigw.put_method_response(
            restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", statusCode="200",
            responseParameters={"method.response.header.Access-Control-Allow-Origin": True},
        )
    except Exception:
        pass
    apigw.put_integration_response(
        restApiId=rest_api_id, resourceId=resource_id, httpMethod="POST", statusCode="200",
        responseParameters={"method.response.header.Access-Control-Allow-Origin": "'*'"},
        responseTemplates={"application/json": resp_tpl},
    )


def main() -> None:
    ident = sts.get_caller_identity()
    account_id = ident["Account"]
    print(f"=== Provisioning Digital Labour Naka in AWS Account {account_id} ({REGION}) ===")

    role_arn = ensure_role(account_id)
    for _, table in COLLECTIONS:
        ensure_table(table)
    ensure_table("lemon_admin_auth")

    admin_phone = os.environ.get("DLC_ADMIN_PHONE", "").strip()
    admin_pass = os.environ.get("DLC_ADMIN_PASSWORD", "").strip()
    if admin_phone and admin_pass:
        ddb.put_item(
            TableName="lemon_admin_auth",
            Item={"id": {"S": f"{admin_phone}#{admin_pass}"}, "role": {"S": "super_admin"}},
        )
        print("[OK] Seeded lemon_admin_auth entry")

    apis = apigw.get_rest_apis(limit=100).get("items", [])
    api = next((a for a in apis if a.get("name") == API_NAME), None)
    if not api:
        api = apigw.create_rest_api(
            name=API_NAME,
            description="Digital Labour Naka Direct DynamoDB REST API",
            endpointConfiguration={"types": ["REGIONAL"]},
        )
    rest_api_id = api["id"]
    print(f"[OK] REST API ID: {rest_api_id}")

    resources = apigw.get_resources(restApiId=rest_api_id, limit=200).get("items", [])
    root_id = next(r["id"] for r in resources if r["path"] == "/")

    def get_or_create_resource(path_part: str) -> str:
        existing = next((r for r in resources if r.get("pathPart") == path_part), None)
        if existing:
            return existing["id"]
        created = apigw.create_resource(restApiId=rest_api_id, parentId=root_id, pathPart=path_part)
        return created["id"]

    for path_part, table in COLLECTIONS:
        res_id = get_or_create_resource(path_part)
        add_collection_methods(rest_api_id, res_id, role_arn, table)
        print(f"[OK] Configured /{path_part} -> {table}")

    admin_res_id = get_or_create_resource("admin-login")
    add_admin_login(rest_api_id, admin_res_id, role_arn)
    print("[OK] Configured /admin-login -> lemon_admin_auth")

    apigw.create_deployment(restApiId=rest_api_id, stageName="prod")
    endpoint = f"https://{rest_api_id}.execute-api.{REGION}.amazonaws.com/prod"
    print(f"\nLIVE_ENDPOINT={endpoint}")


if __name__ == "__main__":
    main()
